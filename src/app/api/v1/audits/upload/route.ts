import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { appendAuditChainLog } from "@/lib/audit/hash-chain";
import { z } from "zod";
import { getPool } from "@/lib/db/pool";
import {
  CANONICAL_HEADERS,
  DEFAULT_STORE_CONTEXT,
  SCHEMA_DRIFT_DEMO_ROWS,
  SCHEMA_DRIFT_HEADERS,
  STANDARD_DEMO_TRANSACTIONS,
  STANDARD_EVIDENCE_REFS,
} from "@/lib/demo/bundles";
import {
  DemoUploadRequestSchema,
  StoreContextPatchSchema,
  StoreContextSchema,
  type EvidenceImageRef,
  type Marketplace,
  type PresetType,
  type SettlementTransactionInput,
  type StoredStoreContext,
  type StoreContext,
} from "@/lib/domain/types";
import { checkAndConsumeRateLimit } from "@/lib/rate-limit";
import {
  MAX_EVIDENCE_IMAGES,
  MAX_SPREADSHEET_BYTES,
  MAX_TOTAL_REQUEST_BYTES,
  UploadValidationError,
  inferBatchMarketplace,
  isAllowedImageMime,
  mapCanonicalRowToTransaction,
  parseSpreadsheetBuffer,
} from "@/lib/upload/parse";

export const runtime = "nodejs";
export const maxDuration = 60;

const ImageTrackingNumbersSchema = z
  .array(z.string().trim().max(128).nullable())
  .max(MAX_EVIDENCE_IMAGES);

function parseOptionalJsonTrackingNumbers(
  raw: FormDataEntryValue | null
): Array<string | null> {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return [];
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    throw new UploadValidationError(
      "Format JSON image_tracking_numbers tidak valid.",
      400
    );
  }
  const result = ImageTrackingNumbersSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new UploadValidationError(
      "Data image_tracking_numbers harus berupa array string/null sesuai urutan foto.",
      400
    );
  }
  return result.data.map((entry) => (entry && entry.trim() ? entry.trim() : null));
}

async function insertTransactions(
  client: PoolClient,
  batchId: string,
  transactions: SettlementTransactionInput[]
): Promise<void> {
  if (transactions.length === 0) return;

  const values: unknown[] = [];
  const placeholders: string[] = [];
  let paramIdx = 1;

  for (const tx of transactions) {
    const rowPlaceholders: string[] = [];
    for (let i = 0; i < 19; i += 1) {
      rowPlaceholders.push(i === 4 ? `$${paramIdx}::date` : `$${paramIdx}`);
      paramIdx += 1;
    }
    placeholders.push(`(${rowPlaceholders.join(", ")})`);
    values.push(
      batchId,
      tx.marketplace,
      tx.order_id,
      tx.sku_code,
      tx.tx_date,
      tx.quantity,
      tx.gross_amount_idr,
      tx.cogs_idr,
      tx.cogs_estimated,
      tx.admin_fee_idr,
      tx.shipping_charged_idr,
      tx.net_payout_idr,
      tx.is_cod_return,
      tx.tracking_number ?? null,
      tx.courier ?? null,
      tx.origin_city ?? null,
      tx.destination_city ?? null,
      tx.billed_weight_gram ?? null,
      tx.evidence_image_url ?? null
    );
  }

  await client.query(
    `INSERT INTO settlement_transactions (
      batch_id, marketplace, order_id, sku_code, tx_date, quantity,
      gross_amount_idr, cogs_idr, cogs_estimated, admin_fee_idr,
      shipping_charged_idr, net_payout_idr, is_cod_return,
      tracking_number, courier, origin_city, destination_city,
      billed_weight_gram, evidence_image_url
    ) VALUES ${placeholders.join(", ")}`,
    values
  );
}

function buildThreadId(presetType: PresetType): string {
  const shortId = crypto.randomUUID().slice(0, 8);
  return `sg-${presetType}-${Date.now()}-${shortId}`;
}

function mergeStoreContext(patch?: Partial<StoreContext>): StoreContext {
  return StoreContextSchema.parse({
    ...DEFAULT_STORE_CONTEXT,
    ...(patch ?? {}),
  });
}

function parseOptionalJsonStoreContext(raw: FormDataEntryValue | null): StoreContext {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return DEFAULT_STORE_CONTEXT;
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    throw new UploadValidationError(
      "Format JSON store_context tidak valid.",
      400
    );
  }
  const result = StoreContextPatchSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new UploadValidationError(
      `Data store_context tidak valid: ${result.error.issues[0]?.message ?? "periksa kembali input"}`,
      400
    );
  }
  return mergeStoreContext(result.data);
}

export async function POST(request: Request) {
  try {
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredBytes = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredBytes) && declaredBytes >= MAX_TOTAL_REQUEST_BYTES) {
        return NextResponse.json(
          {
            error:
              "Total ukuran permintaan melebihi batas 4 MB. Kompres foto bukti terlebih dahulu.",
          },
          { status: 413 }
        );
      }
    }

    const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

    let presetType: PresetType = "custom";
    let fileName = "upload.csv";
    let marketplace: Marketplace = "mixed";
    let storeContext: StoreContext = DEFAULT_STORE_CONTEXT;
    let storedContext: StoredStoreContext = DEFAULT_STORE_CONTEXT;
    let normalizedTxs: SettlementTransactionInput[] = [];
    let totalOrders = 0;
    let grossRevenueIdr = 0;
    let evidenceImagesCount = 0;
    let canonicalReady = false;

    if (contentType.includes("application/json")) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        throw new UploadValidationError("Body JSON tidak valid.", 400);
      }

      const parsed = DemoUploadRequestSchema.safeParse(body);
      if (!parsed.success) {
        throw new UploadValidationError(
          "Payload JSON harus menyertakan { use_demo: true, preset: 'standard' | 'schema_drift' }.",
          400
        );
      }

      storeContext = mergeStoreContext(parsed.data.store_context);
      presetType = parsed.data.preset;

      if (presetType === "standard") {
        fileName = "demo-standard.csv";
        marketplace = "mixed";
        normalizedTxs = STANDARD_DEMO_TRANSACTIONS;
        totalOrders = normalizedTxs.length;
        grossRevenueIdr = normalizedTxs.reduce(
          (sum, tx) => sum + tx.gross_amount_idr,
          0
        );
        evidenceImagesCount = STANDARD_EVIDENCE_REFS.length;
        canonicalReady = true;
        storedContext = {
          ...storeContext,
          _ingest: {
            headers: [...CANONICAL_HEADERS],
            raw_rows: normalizedTxs.map((tx) => ({ ...tx })),
            evidence_images: STANDARD_EVIDENCE_REFS,
            canonical_ready: true,
          },
        };
      } else {
        fileName = "demo-schema-drift.csv";
        marketplace = "mixed";
        totalOrders = SCHEMA_DRIFT_DEMO_ROWS.length;
        grossRevenueIdr = SCHEMA_DRIFT_DEMO_ROWS.reduce((sum, row) => {
          const val = Number(row["Omzet Bruto"] ?? 0);
          return sum + (Number.isFinite(val) ? Math.trunc(val) : 0);
        }, 0);
        evidenceImagesCount = 0;
        canonicalReady = false;
        storedContext = {
          ...storeContext,
          _ingest: {
            headers: [...SCHEMA_DRIFT_HEADERS],
            raw_rows: SCHEMA_DRIFT_DEMO_ROWS,
            evidence_images: [],
            canonical_ready: false,
          },
        };
      }
    } else if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");
      if (!(fileEntry instanceof File)) {
        throw new UploadValidationError(
          "File laporan (.csv atau .xlsx) wajib diunggah.",
          400
        );
      }

      if (fileEntry.size > MAX_SPREADSHEET_BYTES) {
        throw new UploadValidationError(
          "Ukuran file laporan melebihi batas maksimum 2 MB.",
          413
        );
      }

      const imageEntries = [
        ...formData.getAll("images"),
        ...formData.getAll("evidence"),
        ...formData.getAll("evidence_images"),
      ].filter((entry): entry is File => entry instanceof File && entry.size > 0);

      if (imageEntries.length > MAX_EVIDENCE_IMAGES) {
        throw new UploadValidationError(
          `Maksimal ${MAX_EVIDENCE_IMAGES} foto bukti pengiriman diperbolehkan.`,
          400
        );
      }

      const totalBytes =
        fileEntry.size + imageEntries.reduce((acc, f) => acc + f.size, 0);
      if (totalBytes >= MAX_TOTAL_REQUEST_BYTES) {
        throw new UploadValidationError(
          "Total ukuran file dan foto bukti melebihi batas 4 MB.",
          413
        );
      }

      storeContext = parseOptionalJsonStoreContext(formData.get("store_context"));
      const imageTrackingNumbers = parseOptionalJsonTrackingNumbers(
        formData.get("image_tracking_numbers")
      );

      const fileBuffer = Buffer.from(await fileEntry.arrayBuffer());
      const parsedSheet = parseSpreadsheetBuffer(fileEntry.name, fileBuffer);

      const evidenceImages: EvidenceImageRef[] = [];
      for (let idx = 0; idx < imageEntries.length; idx += 1) {
        const img = imageEntries[idx];
        if (!isAllowedImageMime(img.type)) {
          throw new UploadValidationError(
            `Format foto bukti tidak didukung (${img.name}). Gunakan PNG, JPEG, atau WebP.`,
            400
          );
        }
        const imgBuf = Buffer.from(await img.arrayBuffer());
        const base64 = imgBuf.toString("base64");
        const trackingNumber = imageTrackingNumbers[idx] ?? undefined;
        evidenceImages.push({
          ...(trackingNumber ? { tracking_number: trackingNumber } : {}),
          file_name: img.name,
          mime_type: img.type.toLowerCase() as
            | "image/png"
            | "image/jpeg"
            | "image/webp",
          url: `data:${img.type.toLowerCase()};base64,${base64}`,
        });
      }

      fileName = fileEntry.name;
      presetType = "custom";
      totalOrders = parsedSheet.rows.length;

      if (parsedSheet.is_canonical) {
        const evidenceByTracking = new Map<string, string>();
        for (const img of evidenceImages) {
          if (img.tracking_number && img.url) {
            evidenceByTracking.set(
              img.tracking_number.trim().toUpperCase(),
              img.url
            );
          }
        }
        normalizedTxs = parsedSheet.rows.map((row) =>
          mapCanonicalRowToTransaction(row, storeContext, evidenceByTracking)
        );
        marketplace = inferBatchMarketplace(
          normalizedTxs.map((tx) => tx.marketplace)
        );
        grossRevenueIdr = normalizedTxs.reduce(
          (sum, tx) => sum + tx.gross_amount_idr,
          0
        );
      } else {
        marketplace = "mixed";
        grossRevenueIdr = 0;
      }

      evidenceImagesCount = evidenceImages.length;
      canonicalReady = parsedSheet.is_canonical;

      storedContext = {
        ...storeContext,
        _ingest: {
          headers: parsedSheet.headers,
          raw_rows: parsedSheet.rows,
          evidence_images: evidenceImages,
          canonical_ready: parsedSheet.is_canonical,
        },
      };
    } else {
      throw new UploadValidationError(
        "Content-Type tidak didukung. Gunakan application/json untuk demo atau multipart/form-data untuk unggah file.",
        415
      );
    }

    const rate = await checkAndConsumeRateLimit(request);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error:
            "Terlalu banyak permintaan pengecekan dalam waktu singkat. Tunggu beberapa menit lalu coba lagi, atau buka kembali tautan hasil pengecekan sebelumnya.",
          limit: rate.limit,
          window_start: rate.window_start,
        },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": String(rate.limit),
            "X-RateLimit-Remaining": "0",
          },
        }
      );
    }

    const threadId = buildThreadId(presetType);
    const pool = getPool();
    const client = await pool.connect();

    let batchId: string;
    try {
      await client.query("BEGIN");
      const batchResult = await client.query<{ id: string }>(
        `INSERT INTO settlement_batches (
          thread_id, preset_type, store_name, marketplace, file_name,
          store_context, total_orders, gross_revenue_idr, detected_leakage_idr, status
        ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 0, 'PROCESSING')
        RETURNING id`,
        [
          threadId,
          presetType,
          storeContext.store_name,
          marketplace,
          fileName,
          JSON.stringify(storedContext),
          totalOrders,
          grossRevenueIdr,
        ]
      );

      batchId = batchResult.rows[0].id;

      if (normalizedTxs.length > 0) {
        await insertTransactions(client, batchId, normalizedTxs);
      }

      await appendAuditChainLog(
        batchId,
        "DETERMINISTIC_TOOL",
        "BATCH_CREATED",
        {
          batch_id: batchId,
          thread_id: threadId,
          preset_type: presetType,
          file_name: fileName,
          marketplace,
          total_orders: totalOrders,
          gross_revenue_idr: grossRevenueIdr,
          cogs_estimated_count: normalizedTxs.filter((tx) => tx.cogs_estimated)
            .length,
          evidence_images_count: evidenceImagesCount,
          canonical_ready: canonicalReady,
        },
        client
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    return NextResponse.json(
      {
        batch_id: batchId,
        thread_id: threadId,
        preset_type: presetType,
        total_orders: totalOrders,
      },
      {
        status: 201,
        headers: {
          "X-RateLimit-Limit": String(rate.limit),
          "X-RateLimit-Remaining": String(rate.remaining),
        },
      }
    );
  } catch (error) {
    if (error instanceof UploadValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("[POST /api/v1/audits/upload] Unexpected error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memproses unggahan." },
      { status: 500 }
    );
  }
}
