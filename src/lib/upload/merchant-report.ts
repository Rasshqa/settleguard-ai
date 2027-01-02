import { reportSource, type ReportSource } from "./report-source";
import { mapTable, reportTable, SheetError } from "./detail-sheet";
import { CANONICAL_HEADERS, CANONICAL_HEADER_HASH } from "@/lib/demo/bundles";
import { type ParsedSpreadsheet, UploadValidationError } from "./parse";

export function merchantTable(bytes: Uint8Array, sheetName: string | undefined, mapping: FormDataEntryValue | null, origin: ReportSource = { format: "csv", input: "file" }) {
  try {
    const source = reportTable(bytes, sheetName, CANONICAL_HEADERS.length, origin.format);
    const table = mapTable(source, mapping === null ? undefined : JSON.parse(String(mapping)));
    return { ...table, is_canonical: true, header_hash: CANONICAL_HEADER_HASH,
      provenance: { ...origin, sheet: sheetName ?? null, header_row: table.headerRow, columns: table.columns } };
  } catch (error) {
    throw new UploadValidationError(error instanceof SheetError ? error.message : "Periksa format file dan pemetaan kolom.");
  }
}

// The demo mapper tolerates missing values. Never silently coerce a merchant's amounts.
export function validateMerchantReport(sheet: ParsedSpreadsheet, marketplace: string, locations?: { order: number; release: number }[]) {
  if (!sheet.is_canonical || sheet.headers.length !== CANONICAL_HEADERS.length ||
      CANONICAL_HEADERS.some(name => !sheet.headers.includes(name))) {
    throw new UploadValidationError("Kolom laporan harus mengikuti templat CSV.");
  }
  const orders = new Set<string>();
  for (const [index, row] of sheet.rows.entries()) {
    const fail = (field: string) => {
      const link = locations?.[index];
      const where = link ? `Pesanan baris ${link.order}, pencairan baris ${link.release}` : `Baris ${index + 2}`;
      throw new UploadValidationError(`${where}: periksa ${field}.`);
    };
    const order = String(row.order_id ?? "").trim();
    if (!order || orders.has(order)) fail("order_id");
    orders.add(order);
    if (!String(row.sku_code ?? "").trim()) fail("sku_code");
    if (row.marketplace !== marketplace) fail("marketplace dan pilihan sumber laporan");
    if (!/^(true|false|0|1)$/i.test(String(row.is_cod_return))) fail("is_cod_return");
    const date = String(row.tx_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) fail("tx_date (YYYY-MM-DD)");
    if (date.slice(0, 4) !== String(sheet.rows[0].tx_date).slice(0, 4)) fail("tahun laporan");
    for (const key of ["quantity", "billed_weight_gram"]) {
      const value = String(row[key] ?? "");
      if (!value && key === "billed_weight_gram") continue;
      if (!/^\d+$/.test(value) || Number(value) > 2147483647 ||
          (key === "quantity" && Number(value) < 1)) fail(key);
    }
    for (const key of CANONICAL_HEADERS.filter(name => name.endsWith("_idr"))) {
      const value = String(row[key] ?? "");
      const digits = key === "net_payout_idr" ? /^-?\d+$/ : /^\d+$/;
      if (!digits.test(value) || Math.abs(Number(value)) > 999_999_999_999 ||
          (key === "cogs_idr" && !Number(value))) fail(key + " (Rupiah bulat)");
    }
  }
}

export function merchantInputs(form: FormData) {
  const keys = ["file", "marketplace", "ytd_prior_revenue_idr", "margin_percent"];
  if (form.has("column_map")) keys.push("column_map");
  function identify(file: File, prefix = "") {
    const key = prefix + "paste";
    const pasted = form.has(key);
    if (pasted) keys.push(key);
    const source = reportSource(file, pasted);
    if (!source || (pasted && form.get(key) !== "1"))
      throw new UploadValidationError("Gunakan CSV, XLSX, TSV atau TXT bertab.");
    return source;
  }
  let release: { file: File; source: ReportSource; sheet?: string; mapping: string } | undefined;
  if (form.has("pair")) {
    keys.push("pair", "release_file", "release_column_map");
    const file = form.get("release_file");
    const mapping = form.get("release_column_map");
    if (form.get("pair") !== "1" || !(file instanceof File) ||
        typeof mapping !== "string" || typeof form.get("column_map") !== "string") {
      throw new UploadValidationError("Pilih dua laporan dan cocokkan kedua daftar kolom.");
    }
    const sheet = /\.xlsx$/i.test(file.name) ? form.get("release_sheet_name") : undefined;
    if (/\.xlsx$/i.test(file.name)) {
      keys.push("release_sheet_name");
      if (typeof sheet !== "string" || !sheet.trim() || sheet.length > 31)
        throw new UploadValidationError("Pilih lembar detail pencairan.");
    }
    release = { file, source: identify(file, "release_"), mapping, sheet: typeof sheet === "string" ? sheet : undefined };
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new UploadValidationError("Gunakan CSV atau XLSX.");
  const source = identify(file);
  let sheetName: string | undefined;
  if (/\.xlsx$/i.test(file.name)) {
    const sheet = form.get("sheet_name");
    if (typeof sheet !== "string" || !sheet.trim() || sheet.length > 31) {
      throw new UploadValidationError("Pilih lembar detail transaksi Excel.");
    }
    sheetName = sheet;
    keys.push("sheet_name");
  }
  if (form.has("photo")) keys.push("photo", "photo_order");
  if (Array.from(form.keys()).length !== keys.length || keys.some(key => form.getAll(key).length !== 1)) {
    throw new UploadValidationError("Kirim satu laporan beserta marketplace, omzet sebelumnya dan target margin.");
  }
  const market = form.get("marketplace");
  const prior = form.get("ytd_prior_revenue_idr");
  const margin = form.get("margin_percent");
  if (market !== "shopee" && market !== "tiktok_shop") throw new UploadValidationError("Pilih marketplace.");
  if (typeof prior !== "string" || !/^\d{1,15}$/.test(prior)) {
    throw new UploadValidationError("Isi omzet sebelumnya dalam Rupiah bulat. Isi 0 jika belum ada omzet.");
  }
  if (typeof margin !== "string" || !/^[1-9]\d?$/.test(margin) || Number(margin) > 95) {
    throw new UploadValidationError("Isi target margin 1–95 persen.");
  }
  return { market, source, release, sheetName, mapping: form.get("column_map"), ytd_prior_revenue_idr: Number(prior), target_margin_bps: Number(margin) * 100 };
}
