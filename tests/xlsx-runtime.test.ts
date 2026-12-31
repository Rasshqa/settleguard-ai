import { expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseSpreadsheetBuffer } from "@/lib/upload/parse";

it("uses the reviewed SheetJS build and reads synthetic transaction values without column drift", () => {
  expect(XLSX.version).toBe("0.20.3");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ["order_id", "sku_code", "gross_amount_idr"], ["0007", "KOPI", 25000],
  ]), "Demo");
  const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  const result = parseSpreadsheetBuffer("demo.xlsx", buffer);
  expect(result.rows).toEqual([{ order_id: "0007", sku_code: "KOPI", gross_amount_idr: 25000 }]);
});
