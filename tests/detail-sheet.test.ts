import { expect, it } from "vitest";
import * as XLSX from "xlsx";
import { CANONICAL_HEADERS } from "@/lib/upload/columns";
import { detailSheet } from "@/lib/upload/detail-sheet";
import { parseSpreadsheetBuffer } from "@/lib/upload/parse";
import { validateMerchantReport } from "@/lib/upload/merchant-report";

const headers = [...CANONICAL_HEADERS];
const id = "0000123456789123456789";
const record = ["shopee", id, "KOPI", "2026-01-01", 1, 100000, 40000, 4000, 0, 96000, false, "", "", "", "", ""];
function workbook(rows: unknown[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Total"], [500000]]), "Summary");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Detail");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, record]), "Detail B");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" });
}

it("reads exactly one chosen table and preserves text IDs", () => {
  const bytes = workbook([["Report"], [], ["Period", "January"], headers, record]);
  for (const name of ["", "Summary", "Missing"]) expect(() => detailSheet(bytes, name)).toThrow();
  expect(detailSheet(bytes, "Detail").headerRow).toBe(4);
  const data = parseSpreadsheetBuffer("orders.xlsx", bytes, "Detail");
  validateMerchantReport(data, "shopee");
  expect(data.rows).toHaveLength(1);
  expect(data.rows[0].order_id).toBe(id);
});

it("refuses ambiguous tables, incomplete columns, lossy numeric IDs and totals", () => {
  for (const rows of [
    [headers, record, headers, record], [headers.slice(1), record], [headers],
    [headers, ["shopee", 12345678901234568, ...record.slice(2)]],
    [headers, record, ["Total", 100000]], [["a", "b", "c"], headers, record],
    [...Array(16).fill(["title"]), headers, record],
  ]) expect(() => detailSheet(workbook(rows), "Detail")).toThrow();
});

it("keeps the 200-row boundary after metadata", () => {
  const make = (n: number) => workbook([["Report"], headers, ...Array.from({ length: n },
    (_, i) => ["shopee", String(i), ...record.slice(2)])]);
  expect(detailSheet(make(200), "Detail").rows).toHaveLength(200);
  expect(() => detailSheet(make(201), "Detail")).toThrow();
});

it("preserves IDs in a BOM-prefixed, tab-delimited CSV", () => {
  const bytes = Buffer.from("\uFEFF" + headers.join("\t") + "\r\n" + record.join("\t"));
  const data = parseSpreadsheetBuffer("orders.csv", bytes);
  validateMerchantReport(data, "shopee");
  expect(data.rows[0].order_id).toBe(id);
});
