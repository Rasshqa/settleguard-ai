import * as XLSX from "xlsx";
import { CANONICAL_HEADERS } from "./columns";

export const MAX_UPLOAD_ROWS = 200;
export const MAX_SPREADSHEET_BYTES = 2 * 1024 * 1024;
const HEADER_LIMIT = 16;

export class SheetError extends Error {}

function checkFile(bytes: Uint8Array) {
  if (bytes.length > MAX_SPREADSHEET_BYTES || bytes[0] !== 80 || bytes[1] !== 75 ||
      bytes[2] !== 3 || bytes[3] !== 4) throw new SheetError("Pilih file XLSX hingga 2 MB.");
}

export function sheetNames(bytes: Uint8Array) {
  checkFile(bytes);
  return XLSX.read(bytes, { type: "array", bookSheets: true }).SheetNames;
}

// Read only the selected sheet. Browser preview and server use the same rules.
export function detailSheet(bytes: Uint8Array, name: string) {
  checkFile(bytes);
  const names = sheetNames(bytes);
  const index = names.indexOf(name);
  if (!name || index < 0 || names.lastIndexOf(name) !== index ||
      /^(summary|ringkasan|rekap|total)(\b|_)/i.test(name.trim())) {
    throw new SheetError("Pilih lembar detail transaksi, bukan ringkasan.");
  }
  const book = XLSX.read(bytes, { type: "array", sheets: index, sheetRows: HEADER_LIMIT + MAX_UPLOAD_ROWS + 1 });
  const sheet = book.Sheets[name];
  if (!sheet?.["!ref"] || book.Workbook?.Sheets?.[index]?.Hidden) {
    throw new SheetError("Pilih lembar transaksi yang terlihat dan berisi data.");
  }
  const range = XLSX.utils.decode_range(sheet["!fullref"] ?? sheet["!ref"]);
  if (range.e.c >= 128 || range.e.r >= HEADER_LIMIT + MAX_UPLOAD_ROWS) {
    throw new SheetError("Maksimal 200 transaksi, 128 kolom dan 15 baris pengantar.");
  }
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1, defval: "", blankrows: true, range: 0,
  });
  const header = matrix.findIndex(row => row.filter(v => String(v).trim()).length > 2);
  const headers = (matrix[header] ?? []).map(value => String(value).trim());
  while (headers.at(-1) === "") headers.pop();
  if (header < 0 || header >= HEADER_LIMIT || headers.length !== CANONICAL_HEADERS.length ||
      !CANONICAL_HEADERS.every(key => headers.includes(key))) {
    throw new SheetError("Gunakan satu baris judul lengkap sesuai templat di 16 baris pertama. Maksimal dua isian per baris pengantar.");
  }
  if (range.e.r - header > MAX_UPLOAD_ROWS) throw new SheetError("Maksimal 200 transaksi.");
  const rows: Record<string, unknown>[] = [];
  for (const row of matrix.slice(header + 1)) {
    if (row.every(value => value === "")) continue;
    const id = row[headers.indexOf("order_id")];
    if (typeof id !== "string" || !id.trim() || /^(order_id|total|subtotal|grand total|jumlah)(\b|_)/i.test(id.trim()) ||
        row.slice(headers.length).some(value => value !== "")) {
      throw new SheetError("Gunakan ID pesanan berformat teks. Hapus judul berulang, total dan kolom tambahan.");
    }
    rows.push(Object.fromEntries(headers.map((key, i) => [key, row[i]])));
  }
  if (!rows.length) throw new SheetError("Lembar ini belum berisi transaksi.");
  return { headers, rows, headerRow: header + 1 };
}
