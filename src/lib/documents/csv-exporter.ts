import type { SkuPriceUpdate } from "@/lib/domain/types";

const FORMULA_LEAD_REGEX = /^[\s]*[=+\-@\t\r]/;
const CSV_QUOTE_REGEX = /[,"\n\r]/;

export const SKU_PRICE_CSV_HEADERS = [
  "sku_code",
  "current_price_idr",
  "cogs_idr",
  "current_margin_bps",
  "recommended_price_idr",
  "approved_price_idr",
  "projected_margin_bps",
  "delta_idr",
  "created_at",
] as const;

/**
 * Neutralizes spreadsheet formula injection characters (`=`, `+`, `-`, `@`,
 * `\t`, `\r` — including when preceded by leading whitespace) by prefixing a
 * single quote, then applies RFC 4180 CSV quoting when needed.
 */
export function sanitizeCsvCell(value: string): string {
  const raw = String(value ?? "");
  const neutralized =
    FORMULA_LEAD_REGEX.test(raw) || raw.startsWith("\t") || raw.startsWith("\r")
      ? `'${raw}`
      : raw;

  if (CSV_QUOTE_REGEX.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Formats integer Rupiah / basis-point numeric columns without adding a
 * formula-escape quote prefix so negative margins (e.g. -350 bps) stay numeric.
 */
export function formatCsvNumberCell(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.trunc(value));
}

/**
 * Generates a UTF-8 seller-center-ready CSV string from persisted
 * `sku_price_updates` rows with formula-injection protection on all text cells.
 */
export function generateSkuPriceUpdatesCsv(rows: SkuPriceUpdate[]): string {
  const lines: string[] = [SKU_PRICE_CSV_HEADERS.join(",")];

  for (const row of rows) {
    const deltaIdr =
      Math.trunc(row.approved_price_idr) - Math.trunc(row.current_price_idr);

    lines.push(
      [
        sanitizeCsvCell(row.sku_code),
        formatCsvNumberCell(row.current_price_idr),
        formatCsvNumberCell(row.cogs_idr),
        formatCsvNumberCell(row.current_margin_bps),
        formatCsvNumberCell(row.recommended_price_idr),
        formatCsvNumberCell(row.approved_price_idr),
        formatCsvNumberCell(row.projected_margin_bps),
        formatCsvNumberCell(deltaIdr),
        sanitizeCsvCell(row.created_at),
      ].join(",")
    );
  }

  return `${lines.join("\r\n")}\r\n`;
}
