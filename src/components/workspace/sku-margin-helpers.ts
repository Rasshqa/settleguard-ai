import type {
  AuditFinding,
  SettlementTransaction,
  SkuPriceUpdate,
} from "@/lib/domain/types";

export interface SkuMarginRow {
  sku_code: string;
  marketplace: string;
  total_quantity: number;
  current_price_idr: number;
  cogs_idr: number;
  cogs_estimated: boolean;
  current_margin_bps: number;
  recommended_price_idr: number;
  approved_price_idr: number | null;
  target_price_idr: number;
  projected_margin_bps: number;
  is_eroded: boolean;
  is_approved: boolean;
}

function toInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

export function buildSkuMarginRows(
  transactions: SettlementTransaction[],
  findings: AuditFinding[],
  skuPriceUpdates: SkuPriceUpdate[],
  targetMarginBps: number
): SkuMarginRow[] {
  const findingBySku = new Map<string, AuditFinding>();
  for (const f of findings) {
    if (f.finding_type === "MARGIN_EROSION") {
      const code = String(f.details?.sku_code ?? "").trim();
      if (code) findingBySku.set(code, f);
    }
  }

  const updateBySku = new Map<string, SkuPriceUpdate>();
  for (const u of skuPriceUpdates) {
    updateBySku.set(u.sku_code.trim(), u);
  }

  const accMap = new Map<
    string,
    {
      sku_code: string;
      marketplace: string;
      qty: number;
      gross: number;
      cogs: number;
      admin: number;
      shipping: number;
      cogs_estimated: boolean;
    }
  >();

  for (const tx of transactions) {
    if (tx.is_cod_return) continue;
    const code = tx.sku_code.trim();
    if (!code) continue;
    const existing = accMap.get(code);
    if (existing) {
      existing.qty += Math.max(1, toInt(tx.quantity));
      existing.gross += Math.max(0, toInt(tx.gross_amount_idr));
      existing.cogs += Math.max(0, toInt(tx.cogs_idr));
      existing.admin += Math.max(0, toInt(tx.admin_fee_idr));
      existing.shipping += Math.max(0, toInt(tx.shipping_charged_idr));
      existing.cogs_estimated = existing.cogs_estimated || Boolean(tx.cogs_estimated);
    } else {
      accMap.set(code, {
        sku_code: code,
        marketplace: tx.marketplace,
        qty: Math.max(1, toInt(tx.quantity)),
        gross: Math.max(0, toInt(tx.gross_amount_idr)),
        cogs: Math.max(0, toInt(tx.cogs_idr)),
        admin: Math.max(0, toInt(tx.admin_fee_idr)),
        shipping: Math.max(0, toInt(tx.shipping_charged_idr)),
        cogs_estimated: Boolean(tx.cogs_estimated),
      });
    }
  }

  const allSkuCodes = new Set<string>([
    ...accMap.keys(),
    ...findingBySku.keys(),
    ...updateBySku.keys(),
  ]);

  const rows: SkuMarginRow[] = [];

  for (const code of allSkuCodes) {
    const acc = accMap.get(code);
    const finding = findingBySku.get(code);
    const update = updateBySku.get(code);
    const details = finding?.details ?? {};

    let currentPrice = 0;
    let cogsIdr = 0;
    let currentMarginBps = 0;
    let totalQty = acc?.qty ?? Math.max(1, toInt(details.total_quantity));
    let cogsEstimated = acc?.cogs_estimated ?? Boolean(details.cogs_estimated);

    if (acc && acc.gross > 0) {
      currentPrice = Math.floor(acc.gross / acc.qty);
      cogsIdr = Math.floor((acc.cogs + acc.qty - 1) / acc.qty);
      const netProfit = acc.gross - acc.cogs - acc.admin - acc.shipping;
      currentMarginBps = Math.floor((netProfit * 10000) / acc.gross);
    }

    if (finding) {
      if (details.current_price_idr !== undefined) {
        currentPrice = toInt(details.current_price_idr);
      }
      if (details.cogs_idr !== undefined) {
        cogsIdr = toInt(details.cogs_idr);
      }
      if (details.current_margin_bps !== undefined) {
        currentMarginBps = toInt(details.current_margin_bps);
      }
      if (details.total_quantity !== undefined && totalQty <= 0) {
        totalQty = Math.max(1, toInt(details.total_quantity));
      }
      cogsEstimated = cogsEstimated || Boolean(details.cogs_estimated);
    }

    if (update) {
      if (currentPrice <= 0) currentPrice = toInt(update.current_price_idr);
      if (cogsIdr <= 0) cogsIdr = toInt(update.cogs_idr);
      if (!finding && !acc) currentMarginBps = toInt(update.current_margin_bps);
    }

    const recommendedPrice = update
      ? toInt(update.recommended_price_idr)
      : finding
        ? toInt(details.recommended_price_idr ?? finding.expected_amount_idr)
        : currentPrice;

    const approvedPrice = update ? toInt(update.approved_price_idr) : null;
    const targetPrice = approvedPrice ?? recommendedPrice;

    const projectedMarginBps = update
      ? toInt(update.projected_margin_bps)
      : finding
        ? toInt(details.projected_margin_bps)
        : currentMarginBps;

    const isEroded = Boolean(finding) || currentMarginBps < targetMarginBps;

    rows.push({
      sku_code: code,
      marketplace: acc?.marketplace ?? String(details.marketplace ?? "shopee"),
      total_quantity: Math.max(1, totalQty),
      current_price_idr: currentPrice,
      cogs_idr: cogsIdr,
      cogs_estimated: cogsEstimated,
      current_margin_bps: currentMarginBps,
      recommended_price_idr: recommendedPrice,
      approved_price_idr: approvedPrice,
      target_price_idr: targetPrice,
      projected_margin_bps: projectedMarginBps,
      is_eroded: isEroded,
      is_approved: update !== undefined,
    });
  }

  rows.sort((a, b) => a.current_margin_bps - b.current_margin_bps);
  return rows;
}
