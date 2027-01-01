import { simulationProfile } from "@/lib/merchant/simulation-profile";
import { storeActor, storeScope } from "@/lib/session";
import { digest, reviewFields } from "./proposal";
import { revisionContent } from "./canonical";
import { reconcileGates } from "@/lib/agent/graph";
import { appendAuditChainLog } from "@/lib/audit/hash-chain";
import { getPool } from "@/lib/db/pool";
import {
  SHOPEE_DISCOUNTED_ADMIN_BPS,
  computeProjectedMarginBps,
} from "@/lib/rules/audit-rules";
import {
  stripIngestContext,
  type BatchStatus,
  type GateType,
  type HitlApproval,
  type HitlDecision,
} from "@/lib/domain/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResolvableHitlDecision = "APPROVED" | "EDITED" | "REJECTED";

export type OverrideDiffMap = Record<
  string,
  { before: unknown; after: unknown }
>;

export interface ResolveHitlGateInput {
  owner: string | null;
  merchantSession?: string | null;
  proposalHash: string;
  proposalVersion: number;
  revisionHash?: string;
  approvalId: string;
  idempotencyKey: string;
  decision: ResolvableHitlDecision;
  editedPayload?: Record<string, unknown>;
  reviewerNote?: string;
}

export interface ResolveHitlGateResult {
  idempotent_replay: boolean;
  approval: HitlApproval;
  next_gate: GateType | null;
  batch_status: BatchStatus;
  download_url: string | null;
  audit_log_seq?: number;
  graph_resumed?: boolean;
  warning?: string;
}

export class HitlResolutionError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HitlResolutionError";
    this.status = status;
  }
}

const IGNORED_DIFF_KEYS = new Set(["verifier_status"]);
const STORE_PROFILE_KEYS = [
  "store_name",
  "fictional_npwp",
  "owner_name",
  "address",
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (key, idx) => key === keysB[idx] && deepEqual(a[key], b[key])
    );
  }
  return false;
}

function collectDiffs(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  prefix: string,
  out: OverrideDiffMap
): void {
  const keys = Array.from(
    new Set([...Object.keys(before), ...Object.keys(after)])
  );

  for (const key of keys) {
    if (!prefix && IGNORED_DIFF_KEYS.has(key)) {
      continue;
    }

    const beforeVal = before[key];
    const afterVal = after[key];
    const fullKey = prefix ? `${prefix}.${key}` : key;

    if (deepEqual(beforeVal, afterVal)) {
      continue;
    }

    if (isPlainObject(beforeVal) && isPlainObject(afterVal)) {
      collectDiffs(beforeVal, afterVal, fullKey, out);
      continue;
    }

    out[fullKey] = {
      before: beforeVal === undefined ? null : beforeVal,
      after: afterVal === undefined ? null : afterVal,
    };
  }
}

interface Gate3SkuDraftItem {
  sku_code: string;
  current_price_idr: number;
  cogs_idr: number;
  current_margin_bps: number;
  recommended_price_idr: number;
  projected_margin_bps: number;
}

interface Gate3SkuCostMeta {
  avg_admin_bps: number;
  avg_unit_shipping_idr: number;
}

interface ComputedSkuPriceUpdate {
  sku_code: string;
  current_price_idr: number;
  cogs_idr: number;
  current_margin_bps: number;
  recommended_price_idr: number;
  approved_price_idr: number;
  projected_margin_bps: number;
}

function toSafeInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function extractGate3DraftItems(
  proposed: Record<string, unknown>
): Gate3SkuDraftItem[] {
  const structured = isPlainObject(proposed.structured_numbers)
    ? proposed.structured_numbers
    : {};
  const rawItems = Array.isArray(structured.sku_items)
    ? structured.sku_items
    : [];

  return rawItems
    .filter((item): item is Record<string, unknown> => isPlainObject(item))
    .map((item) => ({
      sku_code: String(item.sku_code ?? "").trim(),
      current_price_idr: Math.max(0, toSafeInt(item.current_price_idr)),
      cogs_idr: Math.max(0, toSafeInt(item.cogs_idr)),
      current_margin_bps: toSafeInt(item.current_margin_bps),
      recommended_price_idr: Math.max(0, toSafeInt(item.recommended_price_idr)),
      projected_margin_bps: toSafeInt(item.projected_margin_bps),
    }))
    .filter((item) => item.sku_code.length > 0);
}

/**
 * Extracts and strictly validates Gate 3 edited SKU price overrides.
 * Supports canonical `edited_payload.sku_prices` map (`{ [sku_code]: price }`)
 * as well as `edited_payload.items` array (`[{ sku_code, approved_price_idr }]`).
 */
function parseGate3PriceOverrides(
  edited?: Record<string, unknown>
): Record<string, number> {
  const overrides: Record<string, number> = Object.create(null);
  if (!edited || !isPlainObject(edited)) return overrides;

  const validatePositiveIntIdr = (skuCode: string, rawPrice: unknown): number => {
    if (
      typeof rawPrice !== "number" ||
      !Number.isSafeInteger(rawPrice) ||
      rawPrice <= 0
    ) {
      throw new HitlResolutionError(
        400,
        `Harga SKU "${skuCode}" harus bilangan bulat positif Rupiah.`
      );
    }
    return rawPrice;
  };

  if (isPlainObject(edited.sku_prices)) {
    for (const [skuCode, rawPrice] of Object.entries(edited.sku_prices)) {
      const code = skuCode.trim();
      if (!code) continue;
      overrides[code] = validatePositiveIntIdr(code, rawPrice);
    }
  } else if (Array.isArray(edited.items)) {
    for (const entry of edited.items) {
      if (!isPlainObject(entry)) continue;
      const code = String(entry.sku_code ?? "").trim();
      if (!code) continue;
      overrides[code] = validatePositiveIntIdr(code, entry.approved_price_idr);
    }
  }

  return overrides;
}

function buildGate3SkuUpdatesAndDiff(
  draftItems: Gate3SkuDraftItem[],
  costMetaBySku: Map<string, Gate3SkuCostMeta>,
  overrides: Record<string, number>
): {
  updates: ComputedSkuPriceUpdate[];
  skuPricesMap: Record<string, number>;
  skuDiff: OverrideDiffMap;
} {
  const knownSkus = new Set(draftItems.map((item) => item.sku_code));
  for (const skuCode of Object.keys(overrides)) {
    if (!knownSkus.has(skuCode)) {
      throw new HitlResolutionError(
        400,
        `SKU "${skuCode}" tidak ditemukan dalam daftar rekomendasi Gate 3.`
      );
    }
  }

  const updates: ComputedSkuPriceUpdate[] = [];
  const skuPricesMap: Record<string, number> = {};
  const skuDiff: OverrideDiffMap = {};

  for (const item of draftItems) {
    const meta = costMetaBySku.get(item.sku_code);
    const adminBps = meta?.avg_admin_bps ?? SHOPEE_DISCOUNTED_ADMIN_BPS;
    const unitShippingIdr = meta?.avg_unit_shipping_idr ?? 0;

    const hasOverride = Object.prototype.hasOwnProperty.call(
      overrides,
      item.sku_code
    );
    const approvedPriceIdr = hasOverride
      ? overrides[item.sku_code]
      : item.recommended_price_idr;

    const projectedMarginBps = computeProjectedMarginBps(
      approvedPriceIdr,
      item.cogs_idr,
      adminBps,
      unitShippingIdr
    );

    skuPricesMap[item.sku_code] = approvedPriceIdr;
    updates.push({
      sku_code: item.sku_code,
      current_price_idr: item.current_price_idr,
      cogs_idr: item.cogs_idr,
      current_margin_bps: item.current_margin_bps,
      recommended_price_idr: item.recommended_price_idr,
      approved_price_idr: approvedPriceIdr,
      projected_margin_bps: projectedMarginBps,
    });

    if (approvedPriceIdr !== item.recommended_price_idr) {
      skuDiff[`sku_prices.${item.sku_code}.approved_price_idr`] = {
        before: item.recommended_price_idr,
        after: approvedPriceIdr,
      };
    }
    if (hasOverride && projectedMarginBps !== item.projected_margin_bps) {
      skuDiff[`sku_prices.${item.sku_code}.projected_margin_bps`] = {
        before: item.projected_margin_bps,
        after: projectedMarginBps,
      };
    }
  }

  return { updates, skuPricesMap, skuDiff };
}

/**
 * Pure deep-aware field comparison for edited HITL payloads.
 * Ignores unchanged fields and internal `verifier_status` metadata.
 */
export function computeOverrideDiff(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): OverrideDiffMap {
  const diff: OverrideDiffMap = {};
  collectDiffs(before, after, "", diff);
  return diff;
}

/**
 * Merges edited human override values into the verified proposed payload.
 * Always preserves `structured_numbers` and `verifier_status` from `proposed`
 * so deterministic Rp0 numbers cannot be accidentally dropped or tampered.
 */
export function mergeFinalPayload(
  proposed: Record<string, unknown>,
  edited?: Record<string, unknown>,
  gateType?: GateType
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...proposed };

  if (!edited || !isPlainObject(edited)) {
    return merged;
  }

  // Always preserve protected verified metadata & figures.
  const protectedStructured = proposed.structured_numbers;
  const protectedVerifier = proposed.verifier_status;

  if (typeof edited.narrative_text === "string" && edited.narrative_text.trim()) {
    merged.narrative_text = edited.narrative_text.trim();
  }

  if (
    (!gateType || gateType === "GATE_2_TAX_PMK37") &&
    isPlainObject(edited.store_profile)
  ) {
    const existingProfile = isPlainObject(proposed.store_profile)
      ? proposed.store_profile
      : {};
    const nextProfile: Record<string, unknown> = { ...existingProfile };

    for (const key of STORE_PROFILE_KEYS) {
      const value = edited.store_profile[key];
      if (typeof value === "string" && value.trim()) {
        nextProfile[key] = value.trim();
      }
    }

    if (Object.keys(nextProfile).length > 0) {
      merged.store_profile = nextProfile;
    }
  }

  // Passthrough for Gate 3 SKU pricing edits (validated separately before DB persistence).
  if (gateType === "GATE_3_SKU_PRICING") {
    for (const [key, value] of Object.entries(edited)) {
      if (
        key === "structured_numbers" ||
        key === "verifier_status" ||
        key === "narrative_text" ||
        key === "store_profile"
      ) {
        continue;
      }
      merged[key] = value;
    }
  }

  if (protectedStructured !== undefined) {
    merged.structured_numbers = protectedStructured;
  }
  if (protectedVerifier !== undefined) {
    merged.verifier_status = protectedVerifier;
  }

  return merged;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? new Date().toISOString());
}

function toNullableIsoString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return toIsoString(value);
}

function mapApprovalRow(row: Record<string, unknown>): HitlApproval {
  return {
    ...reviewFields(row),
    id: String(row.id),
    batch_id: String(row.batch_id),
    thread_id: String(row.thread_id),
    gate_type: row.gate_type as GateType,
    idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    proposed_payload: isPlainObject(row.proposed_payload)
      ? row.proposed_payload
      : {},
    final_payload: isPlainObject(row.final_payload) ? row.final_payload : null,
    human_override_diff: isPlainObject(row.human_override_diff)
      ? row.human_override_diff
      : null,
    decision: row.decision as HitlDecision,
    reviewer_note: row.reviewer_note ? String(row.reviewer_note) : null,
    generated_artifact_url: row.generated_artifact_url
      ? String(row.generated_artifact_url)
      : null,
    resolved_at: toNullableIsoString(row.resolved_at),
    created_at: toIsoString(row.created_at),
  };
}

function getNextGateType(gateType: GateType): GateType | null {
  switch (gateType) {
    case "GATE_1_DISPUTE":
      return "GATE_2_TAX_PMK37";
    case "GATE_2_TAX_PMK37":
      return "GATE_3_SKU_PRICING";
    case "GATE_3_SKU_PRICING":
      return null;
  }
}

function getGateActionType(
  gateType: GateType,
  decision: ResolvableHitlDecision
): string {
  const prefix =
    gateType === "GATE_1_DISPUTE"
      ? "GATE_1"
      : gateType === "GATE_2_TAX_PMK37"
        ? "GATE_2"
        : "GATE_3";
  return `${prefix}_${decision}`;
}

async function resolveNextActiveGate(
  queryable: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> },
  batchId: string
): Promise<GateType | null> {
  const res = await queryable.query(
    `SELECT gate_type
     FROM hitl_approvals
     WHERE batch_id = $1 AND decision = 'ACTIVE_PENDING'
     ORDER BY CASE gate_type
       WHEN 'GATE_1_DISPUTE' THEN 1
       WHEN 'GATE_2_TAX_PMK37' THEN 2
       ELSE 3
     END ASC
     LIMIT 1`,
    [batchId]
  );
  return res.rows[0] ? (String(res.rows[0].gate_type) as GateType) : null;
}

async function fetchBatchStatus(
  queryable: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> },
  batchId: string
): Promise<BatchStatus> {
  const res = await queryable.query(
    `SELECT status FROM settlement_batches WHERE id = $1 LIMIT 1`,
    [batchId]
  );
  return (res.rows[0]?.status as BatchStatus | undefined) ?? "WAITING_HITL";
}

/**
 * Resolves an active HITL approval gate atomically in Neon PostgreSQL with
 * idempotency protection, hash-chained audit logging, sequential gate
 * advancement, and best-effort synchronous LangGraph resume.
 */
export async function resolveHitlGate(
  input: ResolveHitlGateInput
): Promise<ResolveHitlGateResult> {
  const approvalId = input.approvalId?.trim() ?? "";
  const idempotencyKey = input.idempotencyKey?.trim() ?? "";
  const decision = input.decision;
  const reviewerNote = input.reviewerNote?.trim() || null;

  if (!idempotencyKey) {
    throw new HitlResolutionError(400, "Header Idempotency-Key wajib diisi.");
  }
  if (idempotencyKey.length > 128) {
    throw new HitlResolutionError(
      400,
      "Header Idempotency-Key maksimal 128 karakter."
    );
  }
  if (!UUID_REGEX.test(approvalId)) {
    throw new HitlResolutionError(400, "approvalId bukan UUID yang valid.");
  }

  const pool = getPool();
  const client = await pool.connect();

  let actorId: string | undefined;
  let updatedApproval: HitlApproval;
  let nextGate: GateType | null = null;
  let batchStatus: BatchStatus = "WAITING_HITL";
  let auditLogSeq: number | undefined;


  try {
    await client.query("BEGIN");

    if (input.merchantSession !== undefined || input.owner?.startsWith("store:")) {
      const actor = await storeActor(input.merchantSession ?? null, "approve", client);
      if (!actor) throw new HitlResolutionError(404, "Gate tidak ditemukan.");
      actorId = actor.user_id;
      input = { ...input, owner: storeScope(actor.store_id) };
    }

    // Lock the parent before the gate, including on replay.
    const target = await client.query(
      `SELECT a.* FROM settlement_batches b JOIN hitl_approvals a ON a.batch_id=b.id
       AND a.thread_id=b.thread_id WHERE a.id=$1 AND b.owner_hash=$2 FOR UPDATE OF b, a`,
      [approvalId, input.owner]
    );
    if (!target.rowCount) throw new HitlResolutionError(404, "Gate tidak ditemukan.");
    const row = target.rows[0];
    const currentApproval = mapApprovalRow(row);
    const review = reviewFields(row);
    if (review.proposal_hash !== input.proposalHash || review.proposal_version !== input.proposalVersion) {
      throw new HitlResolutionError(409, "Draf berubah. Muat ulang dan tinjau kembali.");
    }
    const edited = decision === "EDITED";
    if (edited !== Boolean(input.revisionHash) || edited !== Boolean(input.editedPayload) || !["APPROVED", "EDITED", "REJECTED"].includes(decision)) {
      throw new HitlResolutionError(400, "Keputusan tidak valid.");
    }
    if (input.editedPayload && input.revisionHash !== digest(revisionContent(
      input.proposalHash, input.proposalVersion, input.editedPayload
    ))) throw new HitlResolutionError(409, "Tinjau kembali versi perubahan.");
    const changes = input.editedPayload;
    if (changes) {
      const pricing = row.gate_type === "GATE_3_SKU_PRICING";
      const tax = row.gate_type === "GATE_2_TAX_PMK37";
      const prices = isPlainObject(changes.sku_prices) && Object.keys(changes.sku_prices).length > 0;
      const items = Array.isArray(changes.items) && changes.items.length > 0;
      if ((pricing && prices === items) || (!pricing && (prices || items)) ||
          (!tax && changes.store_profile) || (!pricing && !changes.narrative_text && !changes.store_profile)) {
        throw new HitlResolutionError(400, "Perubahan tidak sesuai langkah.");
      }
    }
    const decisionHash = digest({ ...review, decision, revision: input.revisionHash });
    if (row.idempotency_key === idempotencyKey && row.decision_hash === decisionHash) {
      const next = await resolveNextActiveGate(client, row.batch_id);
      const status = await fetchBatchStatus(client, row.batch_id);
      await client.query("COMMIT");
      return { idempotent_replay: true, approval: currentApproval, next_gate: next,
        batch_status: status, download_url: currentApproval.generated_artifact_url ?? null };
    }

    if (currentApproval.decision !== "ACTIVE_PENDING") {
      await client.query("ROLLBACK");
      throw new HitlResolutionError(
        409,
        "Gate sudah diproses atau belum aktif."
      );
    }

    // 3. Load parent batch context (needed for Gate 2 store_profile diff/sync & batch status).
    const batchRes = await client.query(
      `SELECT id, store_name, store_context, status, preset_type
       FROM settlement_batches
       WHERE id = $1
       FOR UPDATE`,
      [currentApproval.batch_id]
    );
    if ((batchRes.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      throw new HitlResolutionError(404, "Settlement Batch tidak ditemukan.");
    }

    const batchRow = batchRes.rows[0] as Record<string, unknown>;
    batchStatus = (batchRow.status as BatchStatus | undefined) ?? "WAITING_HITL";
    if (batchStatus !== "WAITING_HITL") throw new HitlResolutionError(409, "Batch tidak aktif.");
    const rawStoreContext = isPlainObject(batchRow.store_context)
      ? batchRow.store_context
      : {};
    const cleanStoreContext = stripIngestContext(rawStoreContext);

    if (actorId && batchRow.preset_type === "custom" &&
        currentApproval.gate_type === "GATE_2_TAX_PMK37" && decision !== "REJECTED") {
      const profile = changes?.store_profile;
      const expected = simulationProfile(cleanStoreContext.store_name);
      if (!isPlainObject(profile) || STORE_PROFILE_KEYS.some(key => profile[key] !== expected[key])) {
        throw new HitlResolutionError(400, "Pilih profil contoh untuk PDF simulasi atau lewati langkah pajak.");
      }
    }

    // 4. Compute final_payload, human_override_diff, artifact URL, and Gate 3 SKU updates.
    let finalPayload: Record<string, unknown> | null = null;
    let humanOverrideDiff: OverrideDiffMap | null = null;
    let generatedArtifactUrl: string | null = null;
    let gate3SkuUpdates: ComputedSkuPriceUpdate[] = [];

    if (decision === "REJECTED") {
      finalPayload = null;
      humanOverrideDiff = null;
      generatedArtifactUrl = null;
    } else if (currentApproval.gate_type === "GATE_3_SKU_PRICING") {
      // Load authoritative per-SKU admin bps & unit shipping cost from persisted MARGIN_EROSION findings.
      const metaRes = await client.query(
        `SELECT details
         FROM audit_findings
         WHERE batch_id = $1 AND finding_type = 'MARGIN_EROSION'`,
        [currentApproval.batch_id]
      );
      const costMetaBySku = new Map<string, Gate3SkuCostMeta>();
      for (const row of metaRes.rows) {
        const details = isPlainObject(row.details) ? row.details : {};
        const skuCode = String(details.sku_code ?? "").trim();
        if (!skuCode) continue;
        costMetaBySku.set(skuCode, {
          avg_admin_bps: Math.max(
            0,
            toSafeInt(details.avg_admin_bps, SHOPEE_DISCOUNTED_ADMIN_BPS)
          ),
          avg_unit_shipping_idr: Math.max(
            0,
            toSafeInt(details.avg_unit_shipping_idr, 0)
          ),
        });
      }

      const draftItems = extractGate3DraftItems(
        currentApproval.proposed_payload
      );
      const overrides =
        decision === "EDITED"
          ? parseGate3PriceOverrides(input.editedPayload)
          : {};

      const { updates, skuPricesMap, skuDiff } = buildGate3SkuUpdatesAndDiff(
        draftItems,
        costMetaBySku,
        overrides
      );
      gate3SkuUpdates = updates;

      const basePayload: Record<string, unknown> = {
        ...currentApproval.proposed_payload,
      };
      if (
        decision === "EDITED" &&
        input.editedPayload &&
        typeof input.editedPayload.narrative_text === "string" &&
        input.editedPayload.narrative_text.trim()
      ) {
        basePayload.narrative_text = input.editedPayload.narrative_text.trim();
      }

      finalPayload = {
        ...basePayload,
        // Always keep verified structured_numbers and verifier_status intact.
        structured_numbers: currentApproval.proposed_payload.structured_numbers,
        verifier_status: currentApproval.proposed_payload.verifier_status,
        sku_prices: skuPricesMap,
        approved_sku_updates: updates,
      };

      if (decision === "EDITED") {
        const combinedDiff: OverrideDiffMap = { ...skuDiff };
        if (
          typeof basePayload.narrative_text === "string" &&
          basePayload.narrative_text !==
            currentApproval.proposed_payload.narrative_text
        ) {
          combinedDiff.narrative_text = {
            before: currentApproval.proposed_payload.narrative_text ?? null,
            after: basePayload.narrative_text,
          };
        }
        humanOverrideDiff = combinedDiff;
      } else {
        humanOverrideDiff = null;
      }

      generatedArtifactUrl = `/api/v1/documents/${approvalId}/download`;
    } else if (decision === "APPROVED") {
      finalPayload = { ...currentApproval.proposed_payload };
      if (
        currentApproval.gate_type === "GATE_2_TAX_PMK37" &&
        !isPlainObject(finalPayload.store_profile)
      ) {
        finalPayload.store_profile = {
          store_name: cleanStoreContext.store_name,
          fictional_npwp: cleanStoreContext.fictional_npwp,
          owner_name: cleanStoreContext.owner_name,
          address: cleanStoreContext.address,
        };
      }
      humanOverrideDiff = null;
      generatedArtifactUrl = `/api/v1/documents/${approvalId}/download`;
    } else {
      // EDITED (Gate 1 or Gate 2)
      const beforeBaseline: Record<string, unknown> = {
        ...currentApproval.proposed_payload,
      };
      if (
        currentApproval.gate_type === "GATE_2_TAX_PMK37" &&
        !isPlainObject(beforeBaseline.store_profile)
      ) {
        beforeBaseline.store_profile = {
          store_name: cleanStoreContext.store_name,
          fictional_npwp: cleanStoreContext.fictional_npwp,
          owner_name: cleanStoreContext.owner_name,
          address: cleanStoreContext.address,
        };
      }

      finalPayload = mergeFinalPayload(
        beforeBaseline,
        input.editedPayload,
        currentApproval.gate_type
      );
      const diff = computeOverrideDiff(beforeBaseline, finalPayload);
      humanOverrideDiff = Object.keys(diff).length > 0 ? diff : {};
      generatedArtifactUrl = `/api/v1/documents/${approvalId}/download`;
    }

    if (finalPayload && edited) {
      finalPayload.revision_hash = input.revisionHash;
      finalPayload.revision_version = input.proposalVersion + 1;
      finalPayload.narrative_source = changes?.narrative_text ? "human" : "deterministic_template";
    }

    // 5. Update the resolved gate row.
    const updateRes = await client.query(
      `UPDATE hitl_approvals
       SET decision = $2,
           final_payload = $3::jsonb,
           human_override_diff = $4::jsonb,
           idempotency_key = $5,
           reviewer_note = $6,
           generated_artifact_url = $7,
           decision_hash = $8, resolved_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        approvalId,
        decision,
        finalPayload ? JSON.stringify(finalPayload) : null,
        humanOverrideDiff ? JSON.stringify(humanOverrideDiff) : null,
        idempotencyKey,
        reviewerNote,
        generatedArtifactUrl,
        decisionHash,
      ]
    );
    updatedApproval = mapApprovalRow(
      updateRes.rows[0] as Record<string, unknown>
    );

    // 6. Sync edited store_profile back to settlement_batches on Gate 2 APPROVED/EDITED (preserving _ingest).
    if (
      currentApproval.gate_type === "GATE_2_TAX_PMK37" &&
      (decision === "APPROVED" || decision === "EDITED") &&
      finalPayload &&
      isPlainObject(finalPayload.store_profile)
    ) {
      const editedProfile = finalPayload.store_profile;
      const updatedStoreName =
        typeof editedProfile.store_name === "string" &&
        editedProfile.store_name.trim()
          ? editedProfile.store_name.trim()
          : cleanStoreContext.store_name;
      const updatedNpwp =
        typeof editedProfile.fictional_npwp === "string" &&
        editedProfile.fictional_npwp.trim()
          ? editedProfile.fictional_npwp.trim()
          : cleanStoreContext.fictional_npwp;
      const updatedOwner =
        typeof editedProfile.owner_name === "string" &&
        editedProfile.owner_name.trim()
          ? editedProfile.owner_name.trim()
          : cleanStoreContext.owner_name;
      const updatedAddress =
        typeof editedProfile.address === "string" &&
        editedProfile.address.trim()
          ? editedProfile.address.trim()
          : cleanStoreContext.address;

      const storeChanged =
        updatedStoreName !== cleanStoreContext.store_name ||
        updatedNpwp !== cleanStoreContext.fictional_npwp ||
        updatedOwner !== cleanStoreContext.owner_name ||
        updatedAddress !== cleanStoreContext.address;

      if (storeChanged) {
        const nextStoreContext: Record<string, unknown> = {
          ...rawStoreContext,
          store_name: updatedStoreName,
          fictional_npwp: updatedNpwp,
          owner_name: updatedOwner,
          address: updatedAddress,
        };
        await client.query(
          `UPDATE settlement_batches
           SET store_name = $2,
               store_context = $3::jsonb
           WHERE id = $1`,
          [
            currentApproval.batch_id,
            updatedStoreName,
            JSON.stringify(nextStoreContext),
          ]
        );
      }
    }

    // 7. Sequential gate advancement.
    const candidateNextGate = getNextGateType(currentApproval.gate_type);
    switch (currentApproval.gate_type) {
      case "GATE_1_DISPUTE":
      case "GATE_2_TAX_PMK37": {
        if (candidateNextGate) {
          const advanceRes = await client.query(
            `UPDATE hitl_approvals
             SET decision = 'ACTIVE_PENDING'
             WHERE batch_id = $1
               AND gate_type = $2
               AND decision = 'QUEUED_PENDING'
             RETURNING gate_type`,
            [currentApproval.batch_id, candidateNextGate]
          );
          if (advanceRes.rowCount !== 1) throw new HitlResolutionError(409, "Urutan gate tidak valid.");
          nextGate = candidateNextGate;
        }
        break;
      }
      case "GATE_3_SKU_PRICING": {
        if (decision === "APPROVED" || decision === "EDITED") {
          await client.query(
            `DELETE FROM sku_price_updates WHERE batch_id = $1 AND approval_id = $2`,
            [currentApproval.batch_id, approvalId]
          );

          if (gate3SkuUpdates.length > 0) {
            const valuesPlaceholders: string[] = [];
            const insertParams: unknown[] = [];

            gate3SkuUpdates.forEach((sku, idx) => {
              const offset = idx * 9;
              valuesPlaceholders.push(
                `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9})`
              );
              insertParams.push(
                currentApproval.batch_id,
                approvalId,
                sku.sku_code,
                sku.current_price_idr,
                sku.cogs_idr,
                sku.current_margin_bps,
                sku.recommended_price_idr,
                sku.approved_price_idr,
                sku.projected_margin_bps
              );
            });

            await client.query(
              `INSERT INTO sku_price_updates (
                 batch_id, approval_id, sku_code, current_price_idr,
                 cogs_idr, current_margin_bps, recommended_price_idr,
                 approved_price_idr, projected_margin_bps
               )
               VALUES ${valuesPlaceholders.join(", ")}`,
              insertParams
            );
          }
        }

        await client.query(
          `UPDATE settlement_batches SET status = 'COMPLETED' WHERE id = $1`,
          [currentApproval.batch_id]
        );
        batchStatus = "COMPLETED";
        nextGate = null;
        break;
      }
    }

    // 8. Append tamper-evident HUMAN_USER entry inside the same transaction.
    const auditEntry = await appendAuditChainLog(
      currentApproval.batch_id,
      "HUMAN_USER",
      getGateActionType(currentApproval.gate_type, decision),
      {
        ...(actorId ? { merchant_user_id: actorId } : {}),
        approval_id: approvalId,
        gate_type: currentApproval.gate_type,
        decision,
        thread_id: currentApproval.thread_id,
        proposal_version: input.proposalVersion + Number(edited),
        proposal_hash: input.revisionHash ?? input.proposalHash,
        base_hash: input.proposalHash,
        execution_hash: digest(finalPayload),
        human_override_diff: currentApproval.gate_type === "GATE_3_SKU_PRICING" ? humanOverrideDiff : null,
        changed_fields: Object.keys(humanOverrideDiff ?? {}),
        artifact_generated: Boolean(generatedArtifactUrl),
        ...(currentApproval.gate_type === "GATE_3_SKU_PRICING"
          ? { sku_updates_count: decision === "REJECTED" ? 0 : gate3SkuUpdates.length }
          : {}),
      },
      client
    );
    auditLogSeq = auditEntry.batch_seq;

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);

    // Handle concurrent duplicate double-click racing on UNIQUE(idempotency_key).
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "23505"
    ) {
      throw new HitlResolutionError(409, "Kunci keputusan sudah digunakan.");
    }

    throw error;
  } finally {
    client.release();
  }

  // 9. Synchronously resume LangGraph checkpointer if paused on an interrupt.
  let graphResumed = false;
  let warning: string | undefined;

  try {
    graphResumed = await reconcileGates(updatedApproval.thread_id, input.owner);
  } catch {
    warning = "Keputusan Anda sudah tersimpan dengan aman. Muat ulang halaman bila status langkah berikutnya belum berubah.";
    console.warn("[HITL] LangGraph resume warning");
  }

  return {
    idempotent_replay: false,
    approval: updatedApproval,
    next_gate: nextGate,
    batch_status: batchStatus,
    download_url: updatedApproval.generated_artifact_url ?? null,
    audit_log_seq: auditLogSeq,
    graph_resumed: graphResumed,
    ...(warning ? { warning } : {}),
  };
}
