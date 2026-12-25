import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { z } from "zod";
import { getPool } from "@/lib/db/pool";
import {
  CANONICAL_HEADERS,
  computeHeaderHash,
  normalizeHeaders,
} from "@/lib/demo/bundles";
import type {
  CanonicalField,
  EvidenceImageRef,
  Marketplace,
  SettlementTransactionInput,
  StoreContext,
} from "@/lib/domain/types";
import {
  normalizeMarketplace,
  parseBooleanFlag,
  parseIntegerIdr,
  parseIsoDate,
} from "@/lib/upload/parse";

export type SchemaLookupSource =
  | "system_seed"
  | "cache"
  | "gemini_ai"
  | "deterministic_fallback";

export interface SchemaLookupResult {
  mapping: Record<string, string>;
  headerHash: string;
  cacheHit: boolean;
  source: SchemaLookupSource;
  fallbackUsed: boolean;
}

const SchemaMappingZod = z.object({
  marketplace: z.string().nullable().optional(),
  order_id: z.string().nullable().optional(),
  sku_code: z.string().nullable().optional(),
  tx_date: z.string().nullable().optional(),
  quantity: z.string().nullable().optional(),
  gross_amount_idr: z.string().nullable().optional(),
  cogs_idr: z.string().nullable().optional(),
  admin_fee_idr: z.string().nullable().optional(),
  shipping_charged_idr: z.string().nullable().optional(),
  net_payout_idr: z.string().nullable().optional(),
  is_cod_return: z.string().nullable().optional(),
  tracking_number: z.string().nullable().optional(),
  courier: z.string().nullable().optional(),
  origin_city: z.string().nullable().optional(),
  destination_city: z.string().nullable().optional(),
  billed_weight_gram: z.string().nullable().optional(),
});

const FIELD_SYNONYMS: Record<CanonicalField, string[]> = {
  marketplace: [
    "marketplace",
    "platform",
    "channel",
    "kanal",
    "sumber",
    "toko",
    "asal platform",
  ],
  order_id: [
    "order_id",
    "order id",
    "id orderan",
    "id pesanan",
    "no. pesanan",
    "no pesanan",
    "nomor pesanan",
    "invoice",
    "no order",
    "id order",
  ],
  sku_code: [
    "sku_code",
    "sku code",
    "sku",
    "kode produk",
    "kode sku",
    "kode barang",
    "nomor referensi sku",
    "seller sku",
    "variasi sku",
  ],
  tx_date: [
    "tx_date",
    "tanggal transaksi",
    "tgl transaksi",
    "tanggal pesanan",
    "tgl pesanan",
    "order date",
    "created time",
    "tanggal",
    "date",
    "waktu transaksi",
  ],
  quantity: [
    "quantity",
    "qty",
    "jumlah",
    "kuantitas",
    "total item",
    "unit",
    "pcs",
  ],
  gross_amount_idr: [
    "gross_amount_idr",
    "omzet bruto",
    "harga bruto",
    "total penjualan",
    "penjualan bruto",
    "subtotal produk",
    "total harga produk",
    "order amount",
    "gross revenue",
    "gross amount",
    "omzet",
    "total transaksi",
  ],
  cogs_idr: [
    "cogs_idr",
    "cogs",
    "harga pokok",
    "hpp",
    "modal",
    "harga modal",
    "cost of goods",
    "biaya modal",
  ],
  admin_fee_idr: [
    "admin_fee_idr",
    "biaya layanan platform",
    "biaya admin",
    "biaya layanan",
    "komisi platform",
    "commission fee",
    "platform fee",
    "service fee",
    "admin fee",
    "potongan admin",
    "potongan komisi",
  ],
  shipping_charged_idr: [
    "shipping_charged_idr",
    "potongan ekspedisi",
    "ongkir dibebankan",
    "biaya kirim",
    "biaya pengiriman",
    "ongkos kirim",
    "ongkir",
    "shipping fee",
    "shipping charged",
    "potongan ongkir",
  ],
  net_payout_idr: [
    "net_payout_idr",
    "dana cair bersih",
    "total penghasilan",
    "pendapatan bersih",
    "total settlement",
    "net payout",
    "settlement amount",
    "dana dilepas",
    "pencairan bersih",
    "total cair",
  ],
  is_cod_return: [
    "is_cod_return",
    "status retur cod",
    "retur cod",
    "cod return",
    "is return",
    "status retur",
    "retur",
    "pengembalian cod",
  ],
  tracking_number: [
    "tracking_number",
    "no resi",
    "no. resi",
    "nomor resi",
    "resi",
    "awb",
    "no awb",
    "waybill",
    "tracking no",
  ],
  courier: [
    "courier",
    "kurir",
    "ekspedisi",
    "jasa kirim",
    "shipping provider",
    "logistik",
    "opsi pengiriman",
  ],
  origin_city: [
    "origin_city",
    "kota asal",
    "asal",
    "origin",
    "pengirim kota",
    "kota pengirim",
  ],
  destination_city: [
    "destination_city",
    "kota tujuan",
    "tujuan",
    "destination",
    "penerima kota",
    "kota penerima",
  ],
  billed_weight_gram: [
    "billed_weight_gram",
    "berat ditagih (gr)",
    "berat ditagih",
    "berat paket",
    "berat gram",
    "berat (gr)",
    "berat (g)",
    "billed weight",
    "weight gram",
    "berat",
  ],
};

function sanitizeHeaderToken(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ");
}

function resolveCanonicalHeader(
  rawHeader: string,
  candidates: string[]
): CanonicalField | null {
  const token = sanitizeHeaderToken(rawHeader);
  const exactMap = new Map<string, CanonicalField>();

  for (const field of CANONICAL_HEADERS) {
    exactMap.set(sanitizeHeaderToken(field), field);
    for (const synonym of FIELD_SYNONYMS[field]) {
      exactMap.set(sanitizeHeaderToken(synonym), field);
    }
  }

  const exact = exactMap.get(token);
  if (exact && !candidates.includes(exact)) {
    return exact;
  }

  for (const field of CANONICAL_HEADERS) {
    if (candidates.includes(field)) continue;
    for (const synonym of FIELD_SYNONYMS[field]) {
      const normalizedSyn = sanitizeHeaderToken(synonym);
      if (normalizedSyn.length >= 4 && token.includes(normalizedSyn)) {
        return field;
      }
    }
  }

  return null;
}

/**
 * Deterministic Indonesian/English synonym mapper used when GEMINI_API_KEY
 * is absent or when Gemini inference fails after retry.
 */
export function inferSchemaMappingDeterministic(
  headers: string[]
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const matchedFields: string[] = [];

  for (const rawHeader of headers) {
    const trimmed = rawHeader.trim();
    if (!trimmed) continue;
    const field = resolveCanonicalHeader(trimmed, matchedFields);
    if (field && !mapping[field]) {
      mapping[field] = trimmed;
      matchedFields.push(field);
    }
  }

  return mapping;
}

function validateAgainstRawHeaders(
  rawCandidate: z.infer<typeof SchemaMappingZod>,
  rawHeaders: string[]
): Record<string, string> {
  const byLower = new Map<string, string>();
  for (const h of rawHeaders) {
    const trimmed = h.trim();
    if (trimmed) {
      byLower.set(trimmed.toLowerCase(), trimmed);
    }
  }

  const validated: Record<string, string> = {};
  for (const field of CANONICAL_HEADERS) {
    const proposed = rawCandidate[field];
    if (!proposed || typeof proposed !== "string") continue;
    const exactMatch = byLower.get(proposed.trim().toLowerCase());
    if (exactMatch) {
      validated[field] = exactMatch;
    }
  }

  return validated;
}

function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("timeout") ||
    msg.includes("temporar") ||
    msg.includes("503") ||
    msg.includes("overloaded")
  );
}

async function inferSchemaWithGemini(
  headers: string[],
  marketplace: Marketplace
): Promise<Record<string, string>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const model = new ChatGoogleGenerativeAI({
    model: modelName,
    apiKey,
    temperature: 0,
    maxRetries: 0,
  });

  const structuredModel = model.withStructuredOutput(SchemaMappingZod);
  const prompt = [
    "You are mapping raw Indonesian/English marketplace settlement report CSV/Excel headers to SettleGuard canonical fields.",
    `Marketplace hint: ${marketplace}.`,
    `Raw headers: ${JSON.stringify(headers)}`,
    `Canonical fields: ${JSON.stringify([...CANONICAL_HEADERS])}`,
    "Return each canonical field mapped to the EXACT matching string from Raw headers, or null if no column matches.",
    "Never invent header names not present in Raw headers.",
  ].join("\n");

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const rawResponse = await structuredModel.invoke(prompt);
      const parsed = SchemaMappingZod.safeParse(rawResponse);
      if (!parsed.success) {
        throw new Error(
          `Gemini returned invalid schema mapping: ${parsed.error.message}`
        );
      }
      const validated = validateAgainstRawHeaders(parsed.data, headers);
      if (Object.keys(validated).length === 0) {
        throw new Error("Gemini returned empty validated schema mapping");
      }
      return validated;
    } catch (error) {
      lastError = error;
      if (attempt === 0 && isTransientError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gemini schema inference failed");
}

function toStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim()) {
      result[k] = v.trim();
    }
  }
  return result;
}

/**
 * Looks up a remembered Schema Mapping by SHA-256 header fingerprint in Neon.
 * On cache hit, returns immediately using 0 LLM tokens.
 * On cache miss (Schema Drift), invokes Gemini 2.5 Flash Structured Output once
 * (1 retry on transient error), falls back deterministically when unavailable,
 * and persists the new mapping into schema_mappings.
 */
export async function lookupOrInferSchema(
  headers: string[],
  marketplace: Marketplace
): Promise<SchemaLookupResult> {
  const cleanedHeaders = headers.map((h) => h.trim()).filter(Boolean);
  const normalizedList = normalizeHeaders(cleanedHeaders);
  const headerHash = computeHeaderHash(cleanedHeaders);
  const pool = getPool();

  const cached = await pool.query(
    `SELECT canonical_mapping, created_by
     FROM schema_mappings
     WHERE header_hash = $1
     LIMIT 1`,
    [headerHash]
  );

  if (cached.rowCount && cached.rowCount > 0) {
    const row = cached.rows[0];
    if (row.created_by === "deterministic_fallback") {
      if (process.env.GEMINI_API_KEY?.trim()) {
        try {
          const upgraded = await inferSchemaWithGemini(
            cleanedHeaders,
            marketplace
          );
          const deterministic = inferSchemaMappingDeterministic(cleanedHeaders);
          const usedValues = new Set(
            Object.values(upgraded).map((v) => v.toLowerCase())
          );
          for (const [field, rawHeader] of Object.entries(deterministic)) {
            if (!upgraded[field] && !usedValues.has(rawHeader.toLowerCase())) {
              upgraded[field] = rawHeader;
              usedValues.add(rawHeader.toLowerCase());
            }
          }
          await pool.query(
            `UPDATE schema_mappings
             SET canonical_mapping = $2::jsonb, created_by = 'ai_agent'
             WHERE header_hash = $1`,
            [headerHash, JSON.stringify(upgraded)]
          );
          return {
            mapping: upgraded,
            headerHash,
            cacheHit: false,
            source: "gemini_ai",
            fallbackUsed: false,
          };
        } catch (error) {
          console.warn(
            "[schema-normalizer] Gemini upgrade retry failed, keeping deterministic fallback:",
            error instanceof Error ? error.message : String(error)
          );
        }
      }
      return {
        mapping: toStringRecord(row.canonical_mapping),
        headerHash,
        cacheHit: true,
        source: "deterministic_fallback",
        fallbackUsed: true,
      };
    }

    const source: SchemaLookupSource =
      row.created_by === "system_seed" ? "system_seed" : "cache";
    return {
      mapping: toStringRecord(row.canonical_mapping),
      headerHash,
      cacheHit: true,
      source,
      fallbackUsed: false,
    };
  }

  let mapping: Record<string, string>;
  let source: SchemaLookupSource = "gemini_ai";
  let fallbackUsed = false;

  try {
    mapping = await inferSchemaWithGemini(cleanedHeaders, marketplace);
    // Backfill any unmapped fields deterministically only if Gemini omitted them
    const deterministic = inferSchemaMappingDeterministic(cleanedHeaders);
    const usedValues = new Set(Object.values(mapping).map((v) => v.toLowerCase()));
    for (const [field, rawHeader] of Object.entries(deterministic)) {
      if (!mapping[field] && !usedValues.has(rawHeader.toLowerCase())) {
        mapping[field] = rawHeader;
        usedValues.add(rawHeader.toLowerCase());
      }
    }
  } catch (error) {
    console.warn(
      "[schema-normalizer] Falling back to deterministic header mapper:",
      error instanceof Error ? error.message : String(error)
    );
    mapping = inferSchemaMappingDeterministic(cleanedHeaders);
    source = "deterministic_fallback";
    fallbackUsed = true;
  }

  await pool.query(
    `INSERT INTO schema_mappings (marketplace, header_hash, raw_headers, canonical_mapping, created_by)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
     ON CONFLICT (header_hash) DO NOTHING`,
    [
      marketplace,
      headerHash,
      JSON.stringify(normalizedList),
      JSON.stringify(mapping),
      fallbackUsed ? "deterministic_fallback" : "ai_agent",
    ]
  );

  return {
    mapping,
    headerHash,
    cacheHit: false,
    source,
    fallbackUsed,
  };
}

function getRowFieldValue(
  row: Record<string, unknown>,
  loweredRow: Map<string, unknown>,
  mapping: Record<string, string>,
  field: CanonicalField
): unknown {
  const mappedHeader = mapping[field];
  if (mappedHeader) {
    if (mappedHeader in row) return row[mappedHeader];
    const loweredVal = loweredRow.get(mappedHeader.trim().toLowerCase());
    if (loweredVal !== undefined) return loweredVal;
  }
  if (field in row) return row[field];
  return loweredRow.get(field);
}

/**
 * Converts raw spreadsheet rows into integer-Rupiah SettlementTransactionInput[].
 * When cogs_idr is missing, blank, or zero, estimates COGS from
 * storeContext.default_cogs_bps and marks cogs_estimated = true.
 */
export function normalizeRowsToTransactions(
  rawRows: Array<Record<string, unknown>>,
  mapping: Record<string, string>,
  storeContext: StoreContext,
  evidenceImages: EvidenceImageRef[] = []
): SettlementTransactionInput[] {
  const evidenceByTracking = new Map<string, string>();
  for (const img of evidenceImages) {
    if (img.tracking_number && img.url) {
      evidenceByTracking.set(img.tracking_number.trim().toUpperCase(), img.url);
    }
  }

  return rawRows.map((row, idx) => {
    const loweredRow = new Map<string, unknown>();
    for (const [k, v] of Object.entries(row)) {
      loweredRow.set(k.trim().toLowerCase(), v);
    }

    const read = (field: CanonicalField) =>
      getRowFieldValue(row, loweredRow, mapping, field);

    const gross_amount_idr = Math.max(
      0,
      parseIntegerIdr(read("gross_amount_idr"), 0)
    );

    const rawCogs = read("cogs_idr");
    const parsedCogs =
      rawCogs !== undefined && rawCogs !== null && String(rawCogs).trim() !== ""
        ? parseIntegerIdr(rawCogs, 0)
        : 0;
    const hasCogs = parsedCogs > 0;
    const cogs_idr = hasCogs
      ? parsedCogs
      : Math.floor((gross_amount_idr * storeContext.default_cogs_bps) / 10000);

    const admin_fee_idr = Math.max(0, parseIntegerIdr(read("admin_fee_idr"), 0));
    const shipping_charged_idr = Math.max(
      0,
      parseIntegerIdr(read("shipping_charged_idr"), 0)
    );

    const rawNet = read("net_payout_idr");
    const hasNet =
      rawNet !== undefined && rawNet !== null && String(rawNet).trim() !== "";
    const fallbackNet = gross_amount_idr - admin_fee_idr - shipping_charged_idr;
    const net_payout_idr = hasNet
      ? parseIntegerIdr(rawNet, fallbackNet)
      : fallbackNet;

    const rawTracking = String(read("tracking_number") ?? "").trim();
    const tracking_number = rawTracking || null;

    const rawWeight = read("billed_weight_gram");
    const billed_weight_gram =
      rawWeight !== undefined &&
      rawWeight !== null &&
      String(rawWeight).trim() !== ""
        ? Math.max(0, parseIntegerIdr(rawWeight, 0))
        : null;

    const rawOrderId = String(read("order_id") ?? "").trim();
    const rawSku = String(read("sku_code") ?? "").trim();

    return {
      marketplace: normalizeMarketplace(read("marketplace")),
      order_id: rawOrderId || `ORD-${idx + 1}`,
      sku_code: rawSku || "SKU-UNKNOWN",
      tx_date: parseIsoDate(read("tx_date")),
      quantity: Math.max(1, parseIntegerIdr(read("quantity"), 1)),
      gross_amount_idr,
      cogs_idr,
      cogs_estimated: !hasCogs,
      admin_fee_idr,
      shipping_charged_idr,
      net_payout_idr,
      is_cod_return: parseBooleanFlag(read("is_cod_return")),
      tracking_number,
      courier: String(read("courier") ?? "").trim() || null,
      origin_city: String(read("origin_city") ?? "").trim() || null,
      destination_city: String(read("destination_city") ?? "").trim() || null,
      billed_weight_gram,
      evidence_image_url: tracking_number
        ? evidenceByTracking.get(tracking_number.toUpperCase()) ?? null
        : null,
    };
  });
}
