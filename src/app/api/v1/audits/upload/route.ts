import { guestSlotAvailable } from "@/lib/demo/capacity";
import { activeJury, budget, juryOrigin } from "@/lib/demo/jury-session";
import { redeem } from "@/lib/demo/jury";
import { uploadSession, sessionCookie, browserCookies, merchantCookie, sessionHash, storeActor, storeScope } from "@/lib/session";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { origin } from "@/lib/merchant/http";
import { boundedBody } from "@/lib/upload/body";
import { pairedTable } from "@/lib/upload/paired";
import { merchantTable, merchantInputs, validateMerchantReport } from "@/lib/upload/merchant-report";
import { manualPhoto } from "@/lib/upload/manual-photo";
import { allowsLocalImport } from "@/lib/upload/local-import";
import { canonicalJson } from "@/lib/hitl/canonical";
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
  CustomDemoUploadRequestSchema,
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

const ALLOWED_DEMO_EVIDENCE_PATHS = new Set([
  "/demo/evidence-1.png",
  "/demo/evidence-2.png",
  "/demo/evidence-3.png",
]);

function isAllowedDemoEvidenceUrl(url: string): boolean {
  const trimmed = url.trim();
  if (ALLOWED_DEMO_EVIDENCE_PATHS.has(trimmed)) return true;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
}

function getDemoEvidenceMimeType(
  url: string
): "image/png" | "image/jpeg" | "image/webp" {
  if (url.startsWith("data:image/jpeg;base64,")) return "image/jpeg";
  if (url.startsWith("data:image/webp;base64,")) return "image/webp";
  return "image/png";
}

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

function uploadFingerprint(input: unknown) {
  return crypto.createHash("sha256").update(canonicalJson(input)).digest("hex");
}

async function uploadRate(request: Request) {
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
  return rate;
}

export async function POST(request: Request) {
  try {
    let key = request.headers.get("Idempotency-Key");
    if (key !== null && !/^[\x21-\x7e]{1,128}$/.test(key)) {
      throw new UploadValidationError("Idempotency-Key harus berisi 1–128 karakter ASCII tanpa spasi.", 400);
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredBytes = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredBytes) && declaredBytes >= MAX_TOTAL_REQUEST_BYTES) {
        return NextResponse.json(
          {
            error:
              "Total ukuran permintaan melebihi batas 4 MB. Kurangi ukuran file yang diunggah.",
          },
          { status: 413 }
        );
      }
    }

    const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

    const privateUpload = browserCookies(request).has(merchantCookie);
    const local = !process.env.MERCHANT_ORIGIN && allowsLocalImport();
    const media = contentType.split(";")[0].trim();
    const report = media === "multipart/form-data" && privateUpload;
    const expectedStore = request.headers.get("x-store-id");
    if (privateUpload) {
      try {
        if (request.headers.get("origin") !== origin()) throw new Error();
      } catch {
        throw new UploadValidationError("Asal permintaan tidak valid.", 403);
      }
    }
    if (report) {
      const actor = await storeActor(sessionHash(request), "prepare");
      if (!actor || actor.store_id !== expectedStore) {
        throw new UploadValidationError("Periksa sesi dan pilihan toko Anda.", 403);
      }
    }
    const denied = () => NextResponse.json(
      { error: "Demo publik hanya menerima preset standar atau schema drift." }, { status: 403 }
    );
    let jury: string | null = null;
    if (request.headers.has("x-jury")) {
      if (privateUpload || !juryOrigin(request) || media !== "multipart/form-data" || key !== null) return denied();
      jury = await activeJury(browserCookies(request).get(sessionCookie)?.value);
      if (!jury) return denied();
      if (!await budget("upload", jury)) return NextResponse.json({error:"Batas unggah demo tercapai."}, {status:429});
    }
    if (!jury && !local && !report && media !== "application/json") return denied();

    let fingerprint: string | null = null;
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

    if (media === "application/json") {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        throw new UploadValidationError("Body JSON tidak valid.", 400);
      }

      if (!local) {
        const data = body as Record<string, unknown> | null;
        if (data?.use_demo !== true || (data.preset !== "standard" && data.preset !== "schema_drift")) {
          return denied();
        }
        // The workspace may send optional profile fields. Discard all client overrides.
        body = { use_demo: true, preset: data.preset };
      }

      const isCustomDemo =
        typeof body === "object" &&
        body !== null &&
        (body as Record<string, unknown>).preset === "custom_demo";

      if (isCustomDemo) {
        const parsedCustom = CustomDemoUploadRequestSchema.safeParse(body);
        if (!parsedCustom.success) {
          const issue = parsedCustom.error.issues[0];
          const pathLabel = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
          throw new UploadValidationError(
            `Data simulasi kustom tidak valid: ${pathLabel}${issue?.message ?? "periksa kembali isian pesanan."}`,
            400
          );
        }

        const customPayload = parsedCustom.data;
        if (key) fingerprint = uploadFingerprint(customPayload);
        const mergedCtx = mergeStoreContext(customPayload.store_context);
        storeContext = {
          ...mergedCtx,
          store_name:
            mergedCtx.store_name.trim() || DEFAULT_STORE_CONTEXT.store_name,
          owner_name:
            mergedCtx.owner_name.trim() || DEFAULT_STORE_CONTEXT.owner_name,
          fictional_npwp:
            mergedCtx.fictional_npwp.trim() ||
            DEFAULT_STORE_CONTEXT.fictional_npwp,
        };

        const resolveEvidenceTracking = (row: {
          order_id: string;
          tracking_number?: string | null;
        }): string => {
          const existing = row.tracking_number?.trim();
          if (existing) return existing;
          const clean = row.order_id
            .trim()
            .replace(/[^A-Za-z0-9-]/g, "")
            .slice(0, 24)
            .toUpperCase();
          return `SG-RESI-${clean || "DEMO"}`;
        };

        const rowsWithEvidence = customPayload.rows.filter(
          (row) =>
            typeof row.evidence_image_url === "string" &&
            row.evidence_image_url.trim().length > 0
        );
        if (rowsWithEvidence.length > MAX_EVIDENCE_IMAGES) {
          throw new UploadValidationError(
            `Maksimal ${MAX_EVIDENCE_IMAGES} foto bukti timbangan diperbolehkan per pengecekan.`,
            400
          );
        }

        const evidenceImages: EvidenceImageRef[] = [];
        for (let idx = 0; idx < rowsWithEvidence.length; idx += 1) {
          const row = rowsWithEvidence[idx];
          const url = (row.evidence_image_url ?? "").trim();
          if (!isAllowedDemoEvidenceUrl(url)) {
            throw new UploadValidationError(
              "URL foto bukti timbangan tidak valid. Gunakan gambar bukti bawaan atau gambar PNG/JPEG/WebP yang dibuat dari aplikasi.",
              400
            );
          }
          const resolvedTracking = resolveEvidenceTracking(row);
          const mimeType = getDemoEvidenceMimeType(url);
          const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
          const fileLabel = url.startsWith("/demo/")
            ? url.split("/").pop() || `evidence-${idx + 1}.png`
            : `custom-evidence-${idx + 1}.${ext}`;
          evidenceImages.push({
            tracking_number: resolvedTracking,
            file_name: fileLabel,
            mime_type: mimeType,
            url,
            ...(typeof row.actual_weight_gram === "number" && row.actual_weight_gram > 0
              ? { actual_weight_gram: Math.trunc(row.actual_weight_gram) }
              : {}),
            confidence: 0.97,
          });
        }

        const mappedTxs: SettlementTransactionInput[] = customPayload.rows.map((r) => {
          const gross = Math.max(0, Math.trunc(r.gross_amount_idr));
          const adminFee = Math.max(0, Math.trunc(r.admin_fee_idr));
          const shippingCharged = Math.max(0, Math.trunc(r.shipping_charged_idr));
          const hasCogs = typeof r.cogs_idr === "number" && r.cogs_idr > 0;
          const cogsIdr = hasCogs
            ? Math.trunc(r.cogs_idr as number)
            : Math.floor((gross * storeContext.default_cogs_bps) / 10000);
          const evidenceUrl = r.evidence_image_url?.trim() || null;
          const resolvedTracking = evidenceUrl
            ? resolveEvidenceTracking(r)
            : r.tracking_number?.trim() || null;

          return {
            marketplace: r.marketplace,
            order_id: r.order_id.trim(),
            sku_code: r.sku_code.trim(),
            tx_date: r.tx_date,
            quantity: Math.max(1, Math.trunc(r.quantity)),
            gross_amount_idr: gross,
            cogs_idr: cogsIdr,
            cogs_estimated: !hasCogs,
            admin_fee_idr: adminFee,
            shipping_charged_idr: shippingCharged,
            net_payout_idr: gross - adminFee - shippingCharged,
            is_cod_return: Boolean(r.is_cod_return),
            tracking_number: resolvedTracking,
            courier: r.courier?.trim() || null,
            origin_city: r.origin_city?.trim() || null,
            destination_city: r.destination_city?.trim() || null,
            billed_weight_gram:
              typeof r.billed_weight_gram === "number"
                ? Math.max(0, Math.trunc(r.billed_weight_gram))
                : null,
            evidence_image_url: evidenceUrl,
          };
        });

        marketplace = inferBatchMarketplace(mappedTxs.map((tx) => tx.marketplace));
        totalOrders = mappedTxs.length;
        grossRevenueIdr = mappedTxs.reduce((sum, tx) => sum + tx.gross_amount_idr, 0);
        evidenceImagesCount = evidenceImages.length;

        if (customPayload.header_mode === "schema_drift") {
          presetType = "schema_drift";
          fileName = "simulasi-kolom-berbeda.csv";
          normalizedTxs = [];
          canonicalReady = false;
          const driftedRows: Array<Record<string, unknown>> = customPayload.rows.map(
            (r) => {
              const gross = Math.max(0, Math.trunc(r.gross_amount_idr));
              const adminFee = Math.max(0, Math.trunc(r.admin_fee_idr));
              const shippingCharged = Math.max(0, Math.trunc(r.shipping_charged_idr));
              const hasCogs = typeof r.cogs_idr === "number" && r.cogs_idr > 0;
              const evidenceUrl = r.evidence_image_url?.trim() || null;
              const resolvedTracking = evidenceUrl
                ? resolveEvidenceTracking(r)
                : r.tracking_number?.trim() ?? "";
              return {
                Platform: r.marketplace,
                "ID Orderan": r.order_id.trim(),
                "Kode Produk": r.sku_code.trim(),
                "Tanggal Transaksi": r.tx_date,
                Jumlah: Math.max(1, Math.trunc(r.quantity)),
                "Omzet Bruto": gross,
                "Harga Pokok": hasCogs ? Math.trunc(r.cogs_idr as number) : "",
                "Biaya Layanan Platform": adminFee,
                "Potongan Ekspedisi": shippingCharged,
                "Dana Cair Bersih": gross - adminFee - shippingCharged,
                "Status Retur COD": r.is_cod_return ? "ya" : "tidak",
                "No Resi": resolvedTracking,
                Kurir: r.courier?.trim() ?? "",
                "Kota Asal": r.origin_city?.trim() ?? "",
                "Kota Tujuan": r.destination_city?.trim() ?? "",
                "Berat Ditagih (gr)":
                  typeof r.billed_weight_gram === "number"
                    ? Math.max(0, Math.trunc(r.billed_weight_gram))
                    : "",
              };
            }
          );
          storedContext = {
            ...storeContext,
            _ingest: {
              headers: [...SCHEMA_DRIFT_HEADERS],
              raw_rows: driftedRows,
              evidence_images: evidenceImages,
              canonical_ready: false,
            },
          };
        } else {
          presetType = "custom";
          fileName = "simulasi-kustom.csv";
          normalizedTxs = mappedTxs;
          canonicalReady = true;
          storedContext = {
            ...storeContext,
            _ingest: {
              headers: [...CANONICAL_HEADERS],
              raw_rows: normalizedTxs.map((tx) => ({ ...tx })),
              evidence_images: evidenceImages,
              canonical_ready: true,
            },
          };
        }
      } else {
        const parsed = DemoUploadRequestSchema.safeParse(body);
        if (!parsed.success) {
          throw new UploadValidationError(
            "Payload JSON tidak valid. Gunakan preset data contoh atau daftar pesanan simulasi yang lengkap.",
            400
          );
        }

        storeContext = mergeStoreContext(parsed.data.store_context);
        presetType = parsed.data.preset;
        if (key) fingerprint = uploadFingerprint(parsed.data);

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
      }
    } else if (media === "multipart/form-data") {
      const body = await boundedBody(request, jury ? 65536 : MAX_TOTAL_REQUEST_BYTES - 1);
      if (!body) throw new UploadValidationError("Permintaan terlalu besar.", 413);
      const rawForm = await body.formData().catch(() => null);
      if (!rawForm) throw new UploadValidationError("Formulir tidak dapat dibaca.");
      const formData = jury ? await redeem(jury, rawForm) : rawForm;
      if (!jury && !report && (formData.has("pair") || formData.has("release_file"))) return denied();
      const inputs = report || jury ? merchantInputs(formData) : null;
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
      let parsedSheet;
      try {
        if (inputs?.release) {
          const pair = await pairedTable(fileBuffer, inputs, rows => manualPhoto(formData, rows));
          if ("reconciliation" in pair) {
            if (jury) return NextResponse.json(pair, {headers: {"Cache-Control":"no-store"}});
            const actor = await storeActor(sessionHash(request), "prepare");
            if (!actor || actor.store_id !== expectedStore) return denied();
            const rate = await uploadRate(request);
            if (rate instanceof Response) return rate;
            return NextResponse.json(pair, { headers: { "Cache-Control": "private, no-store" } });
          }
          parsedSheet = pair;
        } else if (inputs) parsedSheet = merchantTable(fileBuffer, inputs.sheetName, inputs.mapping, inputs.source);
        else parsedSheet = parseSpreadsheetBuffer(fileEntry.name, fileBuffer);
      } catch (error) {
        if (error instanceof UploadValidationError) throw error;
        throw new UploadValidationError("File laporan tidak dapat dibaca.");
      }
      if (inputs) {
        if (!inputs.release) validateMerchantReport(parsedSheet, inputs.market);
        storeContext = { ...storeContext, ytd_prior_revenue_idr: inputs.ytd_prior_revenue_idr,
          target_margin_bps: inputs.target_margin_bps,
          ...(jury ? {} : { owner_name: "Belum diisi", address: "Belum diisi", fictional_npwp: "Belum diisi" }) };
      }

      const photo = inputs ? await manualPhoto(formData, parsedSheet.rows) : undefined;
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
      if (key) {
        fingerprint = uploadFingerprint({
          fileName, storeContext, evidenceImages, manual_photo: photo,
          ...(inputs?.release && "provenance" in parsedSheet ? { pair: parsedSheet.provenance } : {}),
          ...(inputs?.source.input === "paste" ? { paste: true } : {}),
          ...(inputs?.mapping ? { mapping: inputs.mapping } : {}),
          ...(inputs?.sheetName ? { sheet: inputs.sheetName } : {}),
          fileDigest: crypto.createHash("sha256").update(fileBuffer).digest("hex"),
        });
      }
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

      evidenceImagesCount = evidenceImages.length + Number(Boolean(photo));
      canonicalReady = parsedSheet.is_canonical;

      storedContext = {
        ...storeContext,
        _ingest: {
          ...("provenance" in parsedSheet ? { provenance: parsedSheet.provenance } : {}),
          headers: parsedSheet.headers,
          raw_rows: parsedSheet.rows,
          evidence_images: evidenceImages,
          manual_photo: photo,
          canonical_ready: parsedSheet.is_canonical,
        },
      };
    } else {
      throw new UploadValidationError(
        "Content-Type tidak didukung. Gunakan application/json untuk demo atau multipart/form-data untuk unggah file.",
        415
      );
    }

    const rate = await uploadRate(request);
    if (rate instanceof Response) return rate;

    const demo = privateUpload || jury ? null : await uploadSession(request);
    const threadId = jury ? "sg-jury-" + crypto.randomUUID() : buildThreadId(presetType);
    const pool = getPool();
    const client = await pool.connect();

    const headers = {
      "X-RateLimit-Limit": String(rate.limit),
      "X-RateLimit-Remaining": String(rate.remaining),
    };
    let batchId: string;
    try {
      await client.query(privateUpload ? "BEGIN" : "BEGIN ISOLATION LEVEL READ COMMITTED");
      const actor = privateUpload ? await storeActor(sessionHash(request), "prepare", client) : null;
      if (privateUpload && (!actor || (report && actor.store_id !== expectedStore))) throw new UploadValidationError("Akses toko ditolak.", 403);
      const owner = actor ? storeScope(actor.store_id) : jury ?? demo?.owner;
      const capacity = actor !== null || await guestSlotAvailable(client);
      if (jury && !(await client.query("SELECT 1 FROM upload_sessions WHERE owner_hash=$1 AND expires_at>clock_timestamp() FOR SHARE", [jury])).rowCount)
        throw new UploadValidationError("Sesi demo berakhir.", 403);
      if (actor) {
        storeContext = { ...storeContext, store_name: actor.name };
        storedContext = { ...storedContext, store_name: actor.name };
        // The shared store scope authorizes reads. Upload keys belong to the submitting member.
        if (key) key = uploadFingerprint({ user: actor.user_id, key });
      }
      const batchResult = !capacity ? null : await client.query<{ id: string }>(
        `INSERT INTO settlement_batches (
          thread_id, preset_type, store_name, marketplace, file_name,
          store_context, total_orders, gross_revenue_idr, detected_leakage_idr, status, owner_hash,
          upload_key, upload_fingerprint, upload_total_orders, store_id
        ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 0, 'PROCESSING', $9, $10, $11, $12, $13)
        ON CONFLICT (owner_hash, upload_key) WHERE upload_key IS NOT NULL DO NOTHING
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
          owner,
          key,
          fingerprint,
          key ? totalOrders : null,
          actor?.store_id ?? null,
        ]
      );

      if (!batchResult?.rowCount) {
        // A separate statement sees the winning commit under READ COMMITTED.
        const prior = await client.query(
          `SELECT id AS batch_id, thread_id, preset_type, upload_total_orders AS total_orders,
                  upload_fingerprint
           FROM settlement_batches WHERE owner_hash = $1 AND upload_key = $2 FOR SHARE`,
          [owner, key]
        );
        const original = prior.rows[0];
        if (!capacity && !original) {
          throw new UploadValidationError("Kapasitas audit demo sudah penuh. Hubungi penyelenggara untuk membuka audit baru.", 503);
        }
        if (!original || original.upload_fingerprint !== fingerprint) {
          throw new UploadValidationError("Idempotency-Key sudah dipakai untuk unggahan lain.", 409);
        }
        await client.query("COMMIT");
        return NextResponse.json({
          batch_id: original.batch_id,
          thread_id: original.thread_id,
          preset_type: original.preset_type,
          total_orders: original.total_orders,
        }, { status: 200, headers });
      }

      batchId = batchResult.rows[0].id;

      if (normalizedTxs.length > 0) {
        await insertTransactions(client, batchId, normalizedTxs);
      }

      await appendAuditChainLog(
        batchId,
        "DETERMINISTIC_TOOL",
        "BATCH_CREATED",
        {
          ...(actor ? { merchant_user_id: actor.user_id } : {}),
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

    const response = NextResponse.json(
      {
        batch_id: batchId,
        thread_id: threadId,
        preset_type: presetType,
        total_orders: totalOrders,
      },
      {
        status: 201,
        headers,
      }
    );
    if (demo?.token) response.cookies.set(sessionCookie, demo.token, {
      httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/",
    });
    return response;
  } catch (error) {
    if (error instanceof UploadValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    console.error("[POST /api/v1/audits/upload] Unexpected error:");
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memproses unggahan." },
      { status: 500 }
    );
  }
}
