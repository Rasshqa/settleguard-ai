import Papa from "papaparse";
import * as XLSX from "xlsx";
import {
  CANONICAL_HEADERS,
  CANONICAL_HEADER_HASH,
  computeHeaderHash,
} from "@/lib/demo/bundles";
import type {
  Marketplace,
  SettlementTransactionInput,
  StoreContext,
  TransactionMarketplace,
} from "@/lib/domain/types";

import { detailSheet, MAX_UPLOAD_ROWS, MAX_SPREADSHEET_BYTES, SheetError } from "./detail-sheet";
export { MAX_UPLOAD_ROWS, MAX_SPREADSHEET_BYTES };
export const MAX_TOTAL_REQUEST_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_EVIDENCE_IMAGES = 3;

const ALLOWED_SPREADSHEET_EXTENSIONS = new Set([".csv", ".xlsx"]);
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
}

export function isAllowedSpreadsheetName(fileName: string): boolean {
  return ALLOWED_SPREADSHEET_EXTENSIONS.has(getFileExtension(fileName));
}

export function isAllowedImageMime(mime: string): boolean {
  return ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase());
}

export interface ParsedSpreadsheet {
  headers: string[];
  rows: Array<Record<string, unknown>>;
  header_hash: string;
  is_canonical: boolean;
}

export function parseSpreadsheetBuffer(
  fileName: string,
  buffer: Buffer,
  sheetName?: string
): ParsedSpreadsheet {
  if (buffer.byteLength > MAX_SPREADSHEET_BYTES) {
    throw new UploadValidationError(
      "Ukuran file laporan melebihi batas maksimum 2 MB."
    );
  }

  const ext = getFileExtension(fileName);
  if (!ALLOWED_SPREADSHEET_EXTENSIONS.has(ext)) {
    throw new UploadValidationError(
      "Format file tidak didukung. Gunakan file .csv atau .xlsx."
    );
  }

  let headers: string[] = [];
  let rows: Array<Record<string, unknown>> = [];

  if (ext === ".csv") {
    const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    if (parsed.errors.length > 0) {
      throw new UploadValidationError(
        `Gagal membaca file CSV: ${parsed.errors[0]?.message ?? "format tidak valid"}`
      );
    }
    headers = (parsed.meta.fields ?? []).map((h) => h.trim()).filter(Boolean);
    rows = parsed.data.filter((row) =>
      Object.values(row).some((val) => String(val ?? "").trim() !== "")
    );
  } else if (sheetName !== undefined) {
    try {
      ({ headers, rows } = detailSheet(buffer, sheetName));
    } catch (error) {
      if (error instanceof SheetError) throw new UploadValidationError(error.message);
      throw error;
    }
  } else {
    if (!buffer.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) {
      throw new UploadValidationError("Format XLSX tidak valid.");
    }
    const workbook = XLSX.read(buffer, { type: "buffer", sheets: 0, sheetRows: MAX_UPLOAD_ROWS + 2 });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new UploadValidationError("File Excel tidak memiliki sheet.");
    }
    const sheet = workbook.Sheets[firstSheetName];
    const range = XLSX.utils.decode_range(sheet["!fullref"] ?? sheet["!ref"] ?? "A1");
    if (range.e.r > MAX_UPLOAD_ROWS || range.e.c >= 128) {
      throw new UploadValidationError("Maksimal 200 baris transaksi dan 128 kolom.");
    }
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      blankrows: false,
    });
    if (matrix.length < 2) {
      throw new UploadValidationError(
        "File Excel harus memiliki baris header dan minimal 1 baris transaksi."
      );
    }
    headers = (matrix[0] ?? [])
      .map((cell) => String(cell ?? "").trim());
    if (headers.some(name => !name)) throw new UploadValidationError("Nama kolom tidak boleh kosong.");
    rows = matrix
      .slice(1)
      .map((rowArr) => {
        const record: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          record[h] = rowArr[idx] ?? "";
        });
        return record;
      })
      .filter((row) =>
        Object.values(row).some((val) => String(val ?? "").trim() !== "")
      );
  }

  if (headers.length === 0) {
    throw new UploadValidationError(
      "File tidak memiliki kolom header yang terbaca."
    );
  }

  if (rows.length === 0) {
    throw new UploadValidationError("File tidak memiliki baris transaksi.");
  }

  if (rows.length > MAX_UPLOAD_ROWS) {
    throw new UploadValidationError(
      `Jumlah baris melebihi batas maksimum ${MAX_UPLOAD_ROWS} transaksi (ditemukan ${rows.length} baris).`
    );
  }

  const header_hash = computeHeaderHash(headers);
  const is_canonical = header_hash === CANONICAL_HEADER_HASH;

  return {
    headers,
    rows,
    header_hash,
    is_canonical,
  };
}

export class UploadValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = "UploadValidationError";
    this.statusCode = statusCode;
  }
}

export function parseIntegerIdr(raw: unknown, fallback: number = 0): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.trunc(raw);
  }
  const str = String(raw ?? "").trim();
  if (!str) return fallback;
  const negative =
    str.startsWith("-") || (str.startsWith("(") && str.endsWith(")"));
  const cleaned = str.replace(/rp/gi, "").replace(/[^0-9.,]/g, "");
  if (!cleaned) return fallback;

  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  let intPart = cleaned;

  if (lastDot !== -1 && lastComma !== -1) {
    // Mixed separators: treat whichever appears last as decimal if <= 2 trailing digits
    const lastSep = Math.max(lastDot, lastComma);
    const trailing = cleaned.length - lastSep - 1;
    intPart = trailing <= 2 ? cleaned.slice(0, lastSep) : cleaned;
  } else if (lastDot !== -1 || lastComma !== -1) {
    const sep = lastDot !== -1 ? "." : ",";
    const parts = cleaned.split(sep);
    if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
      intPart = parts[0];
    } else {
      intPart = parts.join("");
    }
  }

  const digits = intPart.replace(/[^0-9]/g, "");
  if (!digits) return fallback;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return negative ? -parsed : parsed;
}

export function parseBooleanFlag(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  const s = String(raw ?? "").trim().toLowerCase();
  return ["true", "1", "ya", "yes", "retur", "returned", "y"].includes(s);
}

export function parseIsoDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function normalizeMarketplace(raw: unknown): TransactionMarketplace {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s.includes("tiktok") || s.includes("tts")) return "tiktok_shop";
  return "shopee";
}

export function inferBatchMarketplace(
  marketplaces: TransactionMarketplace[]
): Marketplace {
  const unique = new Set(marketplaces);
  if (unique.size === 1) {
    return unique.values().next().value ?? "mixed";
  }
  return "mixed";
}

export function mapCanonicalRowToTransaction(
  row: Record<string, unknown>,
  storeContext: StoreContext,
  evidenceByTracking: Map<string, string>
): SettlementTransactionInput {
  const lowered = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    lowered.set(k.trim().toLowerCase(), v);
  }
  const get = (field: (typeof CANONICAL_HEADERS)[number]) => lowered.get(field);

  const gross_amount_idr = Math.max(0, parseIntegerIdr(get("gross_amount_idr"), 0));
  const rawCogs = get("cogs_idr");
  const hasCogs =
    rawCogs !== undefined &&
    rawCogs !== null &&
    String(rawCogs).trim() !== "" &&
    parseIntegerIdr(rawCogs, 0) > 0;

  const cogs_idr = hasCogs
    ? Math.max(0, parseIntegerIdr(rawCogs, 0))
    : Math.floor((gross_amount_idr * storeContext.default_cogs_bps) / 10000);

  const admin_fee_idr = Math.max(0, parseIntegerIdr(get("admin_fee_idr"), 0));
  const shipping_charged_idr = Math.max(
    0,
    parseIntegerIdr(get("shipping_charged_idr"), 0)
  );
  const rawNet = get("net_payout_idr");
  const net_payout_idr =
    rawNet !== undefined && rawNet !== null && String(rawNet).trim() !== ""
      ? parseIntegerIdr(rawNet, gross_amount_idr - admin_fee_idr - shipping_charged_idr)
      : gross_amount_idr - admin_fee_idr - shipping_charged_idr;

  const trackingRaw = String(get("tracking_number") ?? "").trim();
  const tracking_number = trackingRaw || null;
  const billedWeightRaw = get("billed_weight_gram");
  const billed_weight_gram =
    billedWeightRaw !== undefined &&
    billedWeightRaw !== null &&
    String(billedWeightRaw).trim() !== ""
      ? Math.max(0, parseIntegerIdr(billedWeightRaw, 0))
      : null;

  return {
    marketplace: normalizeMarketplace(get("marketplace")),
    order_id: String(get("order_id") ?? "").trim() || `ORD-${Date.now()}`,
    sku_code: String(get("sku_code") ?? "").trim() || "SKU-UNKNOWN",
    tx_date: parseIsoDate(get("tx_date")),
    quantity: Math.max(1, parseIntegerIdr(get("quantity"), 1)),
    gross_amount_idr,
    cogs_idr,
    cogs_estimated: !hasCogs,
    admin_fee_idr,
    shipping_charged_idr,
    net_payout_idr,
    is_cod_return: parseBooleanFlag(get("is_cod_return")),
    tracking_number,
    courier: String(get("courier") ?? "").trim() || null,
    origin_city: String(get("origin_city") ?? "").trim() || null,
    destination_city: String(get("destination_city") ?? "").trim() || null,
    billed_weight_gram,
    evidence_image_url: tracking_number
      ? evidenceByTracking.get(tracking_number) ??
        evidenceByTracking.get(tracking_number.toUpperCase()) ??
        null
      : null,
  };
}
