import { CANONICAL_HEADERS } from "@/lib/demo/bundles";
import { type ParsedSpreadsheet, UploadValidationError } from "./parse";

// The demo mapper tolerates missing values. Never silently coerce a merchant's amounts.
export function validateMerchantReport(sheet: ParsedSpreadsheet) {
  if (!sheet.is_canonical || sheet.headers.length !== CANONICAL_HEADERS.length ||
      sheet.headers.some((name, i) => name !== CANONICAL_HEADERS[i])) {
    throw new UploadValidationError("Kolom laporan harus mengikuti templat CSV.");
  }
  const orders = new Set<string>();
  for (const [index, row] of sheet.rows.entries()) {
    const fail = (field: string) => {
      throw new UploadValidationError(`Baris ${index + 2}: periksa ${field}.`);
    };
    const order = String(row.order_id ?? "").trim();
    if (!order || orders.has(order)) fail("order_id");
    orders.add(order);
    if (!String(row.sku_code ?? "").trim()) fail("sku_code");
    if (!["shopee", "tiktok_shop"].includes(String(row.marketplace))) fail("marketplace");
    if (!/^(true|false|0|1)$/i.test(String(row.is_cod_return))) fail("is_cod_return");
    const date = String(row.tx_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) fail("tx_date (YYYY-MM-DD)");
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
