import { Command } from "@langchain/langgraph";
import { getCompiledGraph } from "@/lib/agent/graph";
import type { HitlDecisionState } from "@/lib/agent/state";
import { appendAuditChainLog } from "@/lib/audit/hash-chain";
import { getPool } from "@/lib/db/pool";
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

  // Clean passthrough hook for Gate 3 (Ticket 06 extends sku_price_updates execution).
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

async function tryReplayByIdempotencyKey(
  approvalId: string,
  idempotencyKey: string
): Promise<ResolveHitlGateResult | null> {
  const pool = getPool();
  const res = await pool.query(
    `SELECT * FROM hitl_approvals WHERE idempotency_key = $1 LIMIT 1`,
    [idempotencyKey]
  );
  if (res.rowCount === 0) return null;

  const existing = mapApprovalRow(res.rows[0] as Record<string, unknown>);
  if (existing.id !== approvalId) {
    throw new HitlResolutionError(
      409,
      "Idempotency-Key sudah digunakan oleh gate lain."
    );
  }

  const [nextGate, batchStatus] = await Promise.all([
    resolveNextActiveGate(pool, existing.batch_id),
    fetchBatchStatus(pool, existing.batch_id),
  ]);

  return {
    idempotent_replay: true,
    approval: existing,
    next_gate: nextGate,
    batch_status: batchStatus,
    download_url: existing.generated_artifact_url ?? null,
  };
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

  let updatedApproval: HitlApproval;
  let nextGate: GateType | null = null;
  let batchStatus: BatchStatus = "WAITING_HITL";
  let auditLogSeq: number | undefined;
  let resumeDecisionState: HitlDecisionState;

  try {
    await client.query("BEGIN");

    // 1. Check idempotency key globally first.
    const existingByKeyRes = await client.query(
      `SELECT * FROM hitl_approvals WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if ((existingByKeyRes.rowCount ?? 0) > 0) {
      const existing = mapApprovalRow(
        existingByKeyRes.rows[0] as Record<string, unknown>
      );
      if (existing.id === approvalId) {
        const [activeNext, currentBatchStatus] = await Promise.all([
          resolveNextActiveGate(client, existing.batch_id),
          fetchBatchStatus(client, existing.batch_id),
        ]);
        await client.query("COMMIT");
        return {
          idempotent_replay: true,
          approval: existing,
          next_gate: activeNext,
          batch_status: currentBatchStatus,
          download_url: existing.generated_artifact_url ?? null,
        };
      }
      await client.query("ROLLBACK");
      throw new HitlResolutionError(
        409,
        "Idempotency-Key sudah digunakan oleh gate lain."
      );
    }

    // 2. Lock target approval row.
    const targetRes = await client.query(
      `SELECT * FROM hitl_approvals WHERE id = $1 FOR UPDATE`,
      [approvalId]
    );
    if ((targetRes.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      throw new HitlResolutionError(404, "HITL Approval Gate tidak ditemukan.");
    }

    const currentApproval = mapApprovalRow(
      targetRes.rows[0] as Record<string, unknown>
    );

    if (currentApproval.decision !== "ACTIVE_PENDING") {
      await client.query("ROLLBACK");
      throw new HitlResolutionError(
        409,
        "Gate sudah diproses atau belum aktif."
      );
    }

    // 3. Load parent batch context (needed for Gate 2 store_profile diff/sync & batch status).
    const batchRes = await client.query(
      `SELECT id, store_name, store_context, status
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
    const rawStoreContext = isPlainObject(batchRow.store_context)
      ? batchRow.store_context
      : {};
    const cleanStoreContext = stripIngestContext(rawStoreContext);

    // 4. Compute final_payload, human_override_diff, and artifact URL.
    let finalPayload: Record<string, unknown> | null = null;
    let humanOverrideDiff: OverrideDiffMap | null = null;
    let generatedArtifactUrl: string | null = null;

    if (decision === "REJECTED") {
      finalPayload = null;
      humanOverrideDiff = null;
      generatedArtifactUrl = null;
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
      // EDITED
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

    // 5. Update the resolved gate row.
    const updateRes = await client.query(
      `UPDATE hitl_approvals
       SET decision = $2,
           final_payload = $3::jsonb,
           human_override_diff = $4::jsonb,
           idempotency_key = $5,
           reviewer_note = $6,
           generated_artifact_url = $7,
           resolved_at = NOW()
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
          nextGate =
            (advanceRes.rowCount ?? 0) > 0
              ? candidateNextGate
              : await resolveNextActiveGate(client, currentApproval.batch_id);
        }
        break;
      }
      case "GATE_3_SKU_PRICING": {
        // Hook for Ticket 06: insert sku_price_updates and mark batch status = 'COMPLETED'.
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
        approval_id: approvalId,
        gate_type: currentApproval.gate_type,
        decision,
        idempotency_key: idempotencyKey,
        reviewer_note: reviewerNote,
        human_override_diff: decision === "EDITED" ? humanOverrideDiff : null,
        artifact_generated: Boolean(generatedArtifactUrl),
      },
      client
    );
    auditLogSeq = auditEntry.batch_seq;

    resumeDecisionState = {
      decision,
      final_payload: finalPayload ?? undefined,
      human_override_diff: humanOverrideDiff ?? undefined,
      reviewer_note: reviewerNote ?? undefined,
    };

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
      const replayed = await tryReplayByIdempotencyKey(
        approvalId,
        idempotencyKey
      );
      if (replayed) return replayed;
    }

    throw error;
  } finally {
    client.release();
  }

  // 9. Synchronously resume LangGraph checkpointer if paused on an interrupt.
  let graphResumed = false;
  let warning: string | undefined;

  try {
    const graph = getCompiledGraph();
    const config = { configurable: { thread_id: updatedApproval.thread_id } };
    const snapshot = await graph.getState(config);
    if (snapshot?.next && snapshot.next.length > 0) {
      await graph.invoke(new Command({ resume: resumeDecisionState }), config);
      graphResumed = true;
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal melanjutkan checkpoint graph.";
    warning = `Keputusan telah tersimpan di Neon, tetapi resume LangGraph dilewati: ${message}`;
    console.warn("[HITL] LangGraph resume warning:", message);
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
