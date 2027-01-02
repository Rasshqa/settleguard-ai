import * as XLSX from "xlsx";
import Papa from "papaparse";
import { CANONICAL_HEADERS, normalize } from "./columns";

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
export function reportTable(bytes: Uint8Array, name?: string, minimum: number = CANONICAL_HEADERS.length, format = "csv") {
  if (name === undefined) {
    if (bytes.length > MAX_SPREADSHEET_BYTES) throw new SheetError("Maksimal 2 MB.");
    const tab = format === "tsv" || format === "txt";
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new SheetError("Simpan tabel sebagai UTF-8.");
    }
    if (/(?![\t\n\r])\p{Cc}/u.test(text) || (tab && !text.includes("\t"))) {
      throw new SheetError("Gunakan tabel teks UTF-8. TSV dan TXT wajib dipisahkan tab.");
    }
    const csv = Papa.parse<string[]>(text, {
      delimiter: tab ? "\t" : "",
      skipEmptyLines: true, delimitersToGuess: [",", ";", "\t"],
    });
    const [head, ...data] = csv.data;
    if (!head || csv.errors.length || data.some(row => row.length !== head.length)) {
      throw new SheetError("Periksa pemisah dan jumlah kolom tabel.");
    }
    return table(head.map(h => h.trim()), data, 1, minimum);
  }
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
  if (header < 0 || header >= HEADER_LIMIT) {
    throw new SheetError("Gunakan satu baris judul lengkap di 16 baris pertama. Maksimal dua isian per baris pengantar.");
  }
  if (range.e.r - header > MAX_UPLOAD_ROWS) throw new SheetError("Maksimal 200 transaksi.");
  return table(headers, matrix.slice(header + 1), header + 1, minimum);
}

function table(headers: string[], data: unknown[][], headerRow: number, minimum: number) {
  if (headers.length < minimum || headers.length > 128 ||
      headers.some(h => !h || h.length > 128) || new Set(headers.map(normalize)).size !== headers.length) {
    throw new SheetError(`Periksa judul kolom. Gunakan ${minimum}–128 nama unik, tanpa kolom kosong.`);
  }
  const positions: number[] = [];
  const rows = data.filter((row, i) => {
    if (!row.some(v => v !== "")) return false;
    positions.push(headerRow + i + 1);
    return true;
  });
  if (!rows.length || rows.length > MAX_UPLOAD_ROWS || rows.some(row => row.slice(headers.length).some(v => v !== ""))) {
    throw new SheetError("Gunakan 1–200 transaksi tanpa data di luar kolom.");
  }
  return { headers, rows, headerRow, positions };
}

export function mapTable(source: ReturnType<typeof reportTable>, mapping?: unknown, fields: readonly string[] = CANONICAL_HEADERS) {
  const { headers, headerRow } = source;

  const selected = mapping === undefined ? fields : mapping;
  if (!Array.isArray(selected) || selected.length !== fields.length ||
      new Set(selected).size !== fields.length || (mapping === undefined && headers.length !== fields.length) ||
      selected.some((h, i) => !headers.includes(h) || (headers.includes(fields[i]) && h !== fields[i]))) {
    throw new SheetError("Cocokkan setiap kolom wajib dengan satu judul berbeda. Pertahankan nama baku yang sudah ada.");
  }
  const indices = selected.map(h => headers.indexOf(h));
  const rows = source.rows.map(row => {
    const id = row[indices[1]];
    if (typeof id !== "string" || !id.trim() || /^(order_id|total|subtotal|grand total|jumlah|rekap|summary|ringkasan)(\b|_)/i.test(id.trim()) ||
        /^[+-]?\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(id.trim())) {
      throw new SheetError("Gunakan ID pesanan berformat teks. Hapus judul berulang dan total.");
    }
    return Object.fromEntries(fields.map((key, i) => [key, row[indices[i]]]));
  });
  return { headers: [...fields], rows, headerRow, columns: Object.fromEntries(fields.map((key, i) => [key, selected[i]])) };
}

export function detailSheet(bytes: Uint8Array, name: string) {
  return mapTable(reportTable(bytes, name));
}
