import { createHash } from "node:crypto";
import { CANONICAL_HEADER_HASH } from "@/lib/demo/bundles";
import { CANONICAL_HEADERS, ORDER_FIELDS, RELEASE_FIELDS } from "./columns";
import { reportTable, mapTable, SheetError, MAX_SPREADSHEET_BYTES } from "./detail-sheet";
import { UploadValidationError } from "./parse";
import { validateMerchantReport, type merchantInputs } from "./merchant-report";

type Inputs = ReturnType<typeof merchantInputs>;

function sourceLabel(source: Inputs["source"]) {
  return source.input === "paste" ? "tempel" : source.format.toUpperCase();
}

function read(bytes: Uint8Array, label: string, fields: readonly string[], sheet: string | undefined, mapping: string, origin: Inputs["source"]) {
  try {
    const source = reportTable(bytes, sheet, fields.length, origin.format);
    const mapped = mapTable(source, JSON.parse(mapping), fields);
    const provenance = { ...origin, sha256: createHash("sha256").update(bytes).digest("hex"),
      sheet: sheet ?? null, header_row: source.headerRow, columns: mapped.columns };
    const seen = new Set<string>();
    const records = mapped.rows.map((row, i) => {
      const position = source.positions[i];
      const at = label + ", baris " + position;
      const { order_id: id, sku_code: sku } = row;
      if (typeof id !== "string" || typeof sku !== "string" || !sku || id !== id.trim() || sku !== sku.trim() ||
          /^[+-]?\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(sku)) {
        throw new SheetError("Baris " + position + ": gunakan ID dan SKU teks tanpa spasi di tepi.");
      }
      if (seen.has(id)) throw new SheetError("Baris " + position + ": ID berulang. Gunakan satu SKU dan satu pencairan per pesanan.");
      seen.add(id);
      return { row, position, at, key: JSON.stringify([id, sku]) };
    });
    return { provenance, records };
  } catch (error) {
    throw new UploadValidationError(label + " — " + (error instanceof SheetError ? error.message : "Periksa file dan pemetaan kolom."));
  }
}

export async function pairedTable(bytes: Uint8Array, inputs: Inputs,
  validatePreview?: (rows: Record<string, unknown>[]) => Promise<unknown>) {
  const release = inputs.release;
  if (!release || typeof inputs.mapping !== "string") throw new UploadValidationError("Lengkapi kedua laporan.");
  if (release.file.size > MAX_SPREADSHEET_BYTES) throw new UploadValidationError("Pencairan maksimal 2 MB.", 413);
  const orders = read(bytes, "Pesanan", ORDER_FIELDS, inputs.sheetName, inputs.mapping, inputs.source);
  const payments = read(new Uint8Array(await release.file.arrayBuffer()), "Pencairan", RELEASE_FIELDS, release.sheet, release.mapping, release.source);
  const remaining = new Map(payments.records.map(item => [item.key, item]));
  const links: { order: number; release: number }[] = [];
  const releasedGross: number[] = [];
  const rows = orders.records.map(({ row, key, position, at }) => {
    const match = remaining.get(key);
    if (!match) throw new UploadValidationError(at + ": tidak ada pencairan dengan ID dan SKU persis sama.");
    remaining.delete(key);
    const pay = match.row;
    if (pay.marketplace !== inputs.market || row.marketplace !== inputs.market)
      throw new UploadValidationError(match.at + ": periksa marketplace kedua laporan.");
    if (pay.release_status !== "RELEASED")
      throw new UploadValidationError(match.at + ": hanya pencairan penuh berstatus RELEASED yang dapat diperiksa.");
    if (!/^\d+$/.test(String(pay.gross_amount_idr)) || Number(pay.gross_amount_idr) > 999_999_999_999)
      throw new UploadValidationError(match.at + ": periksa bruto pencairan (Rupiah bulat).");
    releasedGross.push(Number(pay.gross_amount_idr));
    links.push({ order: position, release: match.position });
    return { ...row, gross_amount_idr: row.gross_amount_idr, admin_fee_idr: pay.admin_fee_idr, shipping_charged_idr: pay.shipping_charged_idr,
      net_payout_idr: pay.net_payout_idr };
  });
  for (const extra of remaining.values()) throw new UploadValidationError(extra.at + ": pesanan pasangan tidak ditemukan.");
  const result = { headers: [...CANONICAL_HEADERS], rows, is_canonical: true, header_hash: CANONICAL_HEADER_HASH,
    provenance: { orders: orders.provenance, releases: payments.provenance, links } };
  validateMerchantReport(result, inputs.market, links);
  // All inputs are validated integer rupiah <= 10^12 in magnitude. Even
  // four terms stay below Number.MAX_SAFE_INTEGER. Never net across orders.
  const differences = rows.flatMap((row, i) => {
    const orderGross = Number(row.gross_amount_idr);
    const releaseGross = releasedGross[i];
    const admin = Number(row.admin_fee_idr);
    const shipping = Number(row.shipping_charged_idr);
    const payout = Number(row.net_payout_idr);
    const expected = releaseGross - admin - shipping;
    if (orderGross === releaseGross && expected === payout) return [];
    return [{ ...links[i], orderGross, releaseGross, grossDelta: releaseGross - orderGross,
      admin, shipping, expected, payout, payoutDelta: payout - expected }];
  });
  if (differences.length) await validatePreview?.(rows);
  if (differences.length) return { reconciliation: {
    status: "NEEDS_VERIFICATION" as const, checked: rows.length, differences,
    orderSheet: inputs.sheetName ?? sourceLabel(inputs.source),
    releaseSheet: release.sheet ?? sourceLabel(release.source),
  } };
  return result;
}

export type Reconciliation = Extract<Awaited<ReturnType<typeof pairedTable>>, { reconciliation: unknown }>["reconciliation"];
