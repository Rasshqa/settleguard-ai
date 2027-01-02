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

it("requires a bijection and validates mapped values before auditing", async () => {
  const { merchantTable } = await import("@/lib/upload/merchant-report");
  const { suggestions } = await import("@/lib/upload/columns");
  const names: string[] = headers.map(h => h === "order_id" ? "Nomor Pesanan" : h === "admin_fee_idr" ? "Admin Fee" : h);
  expect(suggestions(names)).toEqual(names);
  expect(suggestions([...headers, "Order Number"])[1]).toBe("order_id");
  expect(suggestions([...names, "Order Number"])[1]).toBe("");
  const csv = (values = record, head = names) => Buffer.from([head, values].map(r => [...r].reverse().join(",")).join("\n"));
  const read = (bytes: Buffer, keys: unknown = names) => {
    const data = merchantTable(bytes, undefined, JSON.stringify(keys));
    validateMerchantReport(data, "shopee");
    return data.rows[0];
  };
  expect(read(csv())).toMatchObject({ order_id: id, admin_fee_idr: "4000" });
  for (const bad of [null, {}, names.slice(1), names.map((v, i) => i === 1 ? names[0] : v),
    names.map((v, i) => i === 1 ? "unknown" : v)]) expect(() => read(csv(), bad)).toThrow();
  expect(() => read(csv(record, names.map((v, i) => i === 1 ? "Admin_Fee" : v)))).toThrow();
  for (const [i, value] of [[1, "1.234E+20"], [1, "Total"], [3, "2026-02-30"], [5, ""], [6, "0"], [7, "0.5"]]) {
    expect(() => read(csv(record.map((v, j) => i === j ? value : v)))).toThrow();
  }
  expect(() => read(Buffer.from(csv() + "\n" + csv().toString().split("\n")[1]))).toThrow();
});

it("uses the same strict UTF-8 tab parser for text files and pasted tables", async () => {
  const { merchantTable } = await import("@/lib/upload/merchant-report");
  const { reportSource, pastedReport } = await import("@/lib/upload/report-source");
  const text = "\uFEFF" + headers.join("\t") + "\r\n" + record.join("\t");
  const csv = merchantTable(Buffer.from(text.replaceAll("\t", ",")), undefined, null);
  for (const file of [new File([text], "test.tsv"), new File([text], "test.txt"), pastedReport(text)]) {
    const source = reportSource(file, file.name === "tempel.tsv")!;
    const data = merchantTable(new Uint8Array(await file.arrayBuffer()), undefined, null, source);
    validateMerchantReport(data, "shopee");
    expect(data.rows).toEqual(csv.rows);
    expect(data.provenance).toMatchObject(source);
  }
  const parse = (bytes: Buffer) => merchantTable(bytes, undefined, null, { format: "txt", input: "file" });
  expect(parse(Buffer.from(text.replace("KOPI", '"KOPI\t""A"""'))).rows[0].sku_code).toBe('KOPI\t"A"');
  for (const bad of [Buffer.from(text.replaceAll("\t", ",")), Buffer.from(text.replace("KOPI", "K\0I")),
    Buffer.from(text.replace("KOPI", '"unclosed')), Buffer.from(text.replace("shopee\t", "shopee,")),
    Buffer.concat([Buffer.from(text), Buffer.from([0xff])]), Buffer.from(text, "utf16le"),
    Buffer.from(headers.join("\t") + "\n" + (record.join("\t") + "\n").repeat(201))]) {
    expect(() => parse(bad)).toThrow();
  }
  expect(() => validateMerchantReport(parse(Buffer.from(text.replace("4000\t", "\t"))), "shopee")).toThrow();
  expect(reportSource(new File([text], "fake.txt", { type: "application/pdf" }), false)).toBeNull();
  expect(reportSource(new File([text], "fake.pdf"), false)).toBeNull();
  expect(reportSource(new File([text], "file.csv"), true)).toBeNull();
});
