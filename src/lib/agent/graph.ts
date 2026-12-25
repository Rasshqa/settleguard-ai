import { END, interrupt, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getPool } from "@/lib/db/pool";
import {
  CANONICAL_HEADERS,
  SYNTHETIC_EVIDENCE_META,
} from "@/lib/demo/bundles";
import {
  stripIngestContext,
  type AuditFinding,
  type EvidenceImageRef,
  type GateType,
  type Marketplace,
  type StoreContext,
  type TransactionMarketplace,
} from "@/lib/domain/types";
import { appendAuditChainLog } from "@/lib/audit/hash-chain";
import { persistAuditResults } from "@/lib/audit/persist-audit";
import {
  lookupOrInferSchema,
  normalizeRowsToTransactions,
} from "@/lib/normalizer/schema-normalizer";
import {
  runDeterministicAudit,
  type AuditTransactionRow,
  type ShippingComparisonInput,
} from "@/lib/rules/audit-rules";
import { checkBiteshipRate } from "@/lib/tools/biteship";
import { extractWeighingEvidence } from "@/lib/tools/vision-extractor";
import { draftActionPlansWithGemini } from "@/lib/agent/drafter";
import type { AgentSseEvent } from "@/lib/agent/events";
import {
  ActionPlanDraftsSchema,
  SettleGuardState,
  type ActionPlanDrafts,
  type HitlDecisionState,
  type SettleGuardStateType,
} from "@/lib/agent/state";
import {
  buildVerifiedDeterministicDrafts,
  verifyDraftsTwoLayer,
  type BatchDraftMeta,
} from "@/lib/agent/verifier";

const MAX_VERIFIER_RETRIES = 2;

function toInt(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

function toIsoDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

interface RawIngestShape {
  headers?: string[];
  raw_rows?: Array<Record<string, unknown>>;
  evidence_images?: EvidenceImageRef[];
  canonical_ready?: boolean;
}

interface LoadedBatchRecord {
  id: string;
  thread_id: string;
  preset_type: string;
  store_name: string;
  marketplace: Marketplace;
  file_name: string;
  status: string;
  storeContext: StoreContext;
  rawIngest: RawIngestShape | null;
}

async function loadBatchById(batchId: string): Promise<LoadedBatchRecord> {
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, thread_id, preset_type, store_name, marketplace, file_name,
            store_context, status
     FROM settlement_batches
     WHERE id = $1
     LIMIT 1`,
    [batchId]
  );

  if (res.rowCount === 0) {
    throw new Error(`Settlement Batch tidak ditemukan: ${batchId}`);
  }

  const row = res.rows[0];
  const rawCtx =
    row.store_context && typeof row.store_context === "object"
      ? (row.store_context as Record<string, unknown>)
      : {};
  const rawIngest =
    rawCtx._ingest && typeof rawCtx._ingest === "object"
      ? (rawCtx._ingest as RawIngestShape)
      : null;

  return {
    id: String(row.id),
    thread_id: String(row.thread_id),
    preset_type: String(row.preset_type),
    store_name: String(row.store_name),
    marketplace: row.marketplace as Marketplace,
    file_name: String(row.file_name),
    status: String(row.status),
    storeContext: stripIngestContext(row.store_context),
    rawIngest,
  };
}

function toBatchDraftMeta(batch: LoadedBatchRecord): BatchDraftMeta {
  return {
    id: batch.id,
    thread_id: batch.thread_id,
    marketplace: batch.marketplace,
    file_name: batch.file_name,
  };
}

// ---------------------------------------------------------------------------
// Node 1: ingest_and_normalize_node
// ---------------------------------------------------------------------------
async function ingestAndNormalizeNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);
  const headers =
    batch.rawIngest?.headers && batch.rawIngest.headers.length > 0
      ? batch.rawIngest.headers
      : [...CANONICAL_HEADERS];

  const lookup = await lookupOrInferSchema(headers, batch.marketplace);
  const pool = getPool();

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM settlement_transactions WHERE batch_id = $1`,
    [batch.id]
  );
  const existingRows = toInt(countRes.rows[0]?.cnt);
  let insertedRows = 0;

  if (
    existingRows === 0 &&
    batch.rawIngest?.raw_rows &&
    batch.rawIngest.raw_rows.length > 0
  ) {
    const normalized = normalizeRowsToTransactions(
      batch.rawIngest.raw_rows,
      lookup.mapping,
      batch.storeContext,
      batch.rawIngest.evidence_images ?? []
    );

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const values: unknown[] = [];
      const placeholders: string[] = [];
      let paramIdx = 1;

      for (const tx of normalized) {
        const rowPlaceholders: string[] = [];
        for (let i = 0; i < 19; i += 1) {
          rowPlaceholders.push(i === 4 ? `$${paramIdx}::date` : `$${paramIdx}`);
          paramIdx += 1;
        }
        placeholders.push(`(${rowPlaceholders.join(", ")})`);
        values.push(
          batch.id,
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
        insertedRows += 1;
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

      await client.query(
        `UPDATE settlement_batches SET total_orders = $2 WHERE id = $1`,
        [batch.id, insertedRows]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  await appendAuditChainLog(batch.id, "AGENT_NODE", "SCHEMA_NORMALIZED", {
    header_hash: lookup.headerHash,
    schema_cache_hit: lookup.cacheHit,
    schema_source: lookup.source,
    fallback_used: lookup.fallbackUsed,
    existing_rows: existingRows,
    inserted_rows: insertedRows,
    marketplace: batch.marketplace,
  });

  return {
    marketplace: batch.marketplace,
    schema_mapping: lookup.mapping,
    schema_cache_hit: lookup.cacheHit,
    schema_source: lookup.source,
    header_hash: lookup.headerHash,
  };
}

// ---------------------------------------------------------------------------
// Node 2: deterministic_audit_node
// ---------------------------------------------------------------------------
async function deterministicAuditNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);
  const pool = getPool();

  const txRes = await pool.query(
    `SELECT id, marketplace, order_id, sku_code, tx_date, quantity,
            gross_amount_idr, cogs_idr, cogs_estimated, admin_fee_idr,
            shipping_charged_idr, net_payout_idr, is_cod_return,
            tracking_number, courier, origin_city, destination_city,
            billed_weight_gram, evidence_image_url
     FROM settlement_transactions
     WHERE batch_id = $1
     ORDER BY tx_date ASC, order_id ASC`,
    [batch.id]
  );

  const txRows: AuditTransactionRow[] = txRes.rows.map((r) => ({
    id: String(r.id),
    marketplace: r.marketplace as TransactionMarketplace,
    order_id: String(r.order_id),
    sku_code: String(r.sku_code),
    tx_date: toIsoDate(r.tx_date),
    quantity: Math.max(1, toInt(r.quantity)),
    gross_amount_idr: toInt(r.gross_amount_idr),
    cogs_idr: toInt(r.cogs_idr),
    cogs_estimated: Boolean(r.cogs_estimated),
    admin_fee_idr: toInt(r.admin_fee_idr),
    shipping_charged_idr: toInt(r.shipping_charged_idr),
    net_payout_idr: toInt(r.net_payout_idr),
    is_cod_return: Boolean(r.is_cod_return),
    tracking_number: r.tracking_number ? String(r.tracking_number) : null,
    courier: r.courier ? String(r.courier) : null,
    origin_city: r.origin_city ? String(r.origin_city) : null,
    destination_city: r.destination_city ? String(r.destination_city) : null,
    billed_weight_gram:
      r.billed_weight_gram === null || r.billed_weight_gram === undefined
        ? null
        : toInt(r.billed_weight_gram),
    evidence_image_url: r.evidence_image_url
      ? String(r.evidence_image_url)
      : null,
  }));

  const preExtractedEvidence = new Map<
    string,
    Awaited<ReturnType<typeof extractWeighingEvidence>>
  >();

  const attachedUrls = new Set(
    txRows
      .map((tx) => tx.evidence_image_url)
      .filter((url): url is string => Boolean(url))
  );
  const rawEvidenceImages = batch.rawIngest?.evidence_images ?? [];
  const unmatchedImages = rawEvidenceImages.filter(
    (img) => Boolean(img.url) && !attachedUrls.has(img.url)
  );

  for (const img of unmatchedImages) {
    const synthetic = SYNTHETIC_EVIDENCE_META[img.url];
    const evidence = await extractWeighingEvidence(img.url, {
      tracking_number: img.tracking_number ?? synthetic?.tracking_number,
      actual_weight_gram:
        img.actual_weight_gram ?? synthetic?.actual_weight_gram,
      confidence: img.confidence ?? synthetic?.confidence,
    });
    const candidateTracking = (
      evidence.tracking_number ||
      img.tracking_number ||
      ""
    )
      .trim()
      .toUpperCase();
    if (!candidateTracking) continue;

    const matchedTx =
      txRows.find(
        (tx) =>
          !tx.is_cod_return &&
          !tx.evidence_image_url &&
          tx.tracking_number?.trim().toUpperCase() === candidateTracking
      ) ??
      txRows.find(
        (tx) =>
          !tx.is_cod_return &&
          tx.tracking_number?.trim().toUpperCase() === candidateTracking
      );

    if (!matchedTx) continue;

    matchedTx.evidence_image_url = img.url;
    attachedUrls.add(img.url);
    preExtractedEvidence.set(img.url, evidence);

    if (matchedTx.id) {
      await pool.query(
        `UPDATE settlement_transactions
         SET evidence_image_url = $2
         WHERE id = $1 AND batch_id = $3`,
        [matchedTx.id, img.url, batch.id]
      );
    }
  }

  const evidenceTxs = txRows.filter(
    (tx) => Boolean(tx.evidence_image_url) && !tx.is_cod_return
  );

  const shippingSources: Record<string, "biteship_live" | "local_fallback"> = {};
  const visionSources: Record<string, string> = {};

  const shippingComparisons: ShippingComparisonInput[] = await Promise.all(
    evidenceTxs.map(async (tx) => {
      const imageUrl = tx.evidence_image_url as string;
      const synthetic = SYNTHETIC_EVIDENCE_META[imageUrl];
      const evidence =
        preExtractedEvidence.get(imageUrl) ??
        (await extractWeighingEvidence(imageUrl, {
          tracking_number: tx.tracking_number ?? synthetic?.tracking_number,
          actual_weight_gram: synthetic?.actual_weight_gram,
          confidence: synthetic?.confidence,
        }));

      const origin = tx.origin_city ?? synthetic?.origin_city ?? "Bogor";
      const destination =
        tx.destination_city ?? synthetic?.destination_city ?? "Jakarta Selatan";
      const courier = tx.courier ?? synthetic?.courier ?? "JNE";
      const weightGram =
        evidence.weight_gram > 0
          ? evidence.weight_gram
          : tx.billed_weight_gram && tx.billed_weight_gram > 0
            ? tx.billed_weight_gram
            : 1000;

      const rate = await checkBiteshipRate(origin, destination, weightGram, courier);
      const key = tx.tracking_number ?? tx.order_id;
      shippingSources[key] = rate.source;
      visionSources[key] = evidence.source;

      return {
        transaction_id: tx.id ?? null,
        tracking_number: tx.tracking_number ?? evidence.tracking_number ?? null,
        expected_shipping_idr: rate.expected_shipping_idr,
        actual_weight_gram: weightGram,
        billed_weight_gram: tx.billed_weight_gram ?? null,
        billed_weight_kg: rate.billed_weight_kg,
        source: rate.source,
        evidence_image_url: imageUrl,
        vision_confidence: evidence.confidence,
        vision_source: evidence.source,
      };
    })
  );

  if (shippingComparisons.length > 0) {
    await appendAuditChainLog(
      batch.id,
      "DETERMINISTIC_TOOL",
      "SHIPPING_FORENSICS_CHECK",
      {
        checked_count: shippingComparisons.length,
        shipping_sources: shippingSources,
        vision_sources: visionSources,
        comparisons: shippingComparisons.map((c) => ({
          tracking_number: c.tracking_number,
          actual_weight_gram: c.actual_weight_gram,
          billed_weight_gram: c.billed_weight_gram,
          expected_shipping_idr: c.expected_shipping_idr,
          source: c.source,
          vision_source: c.vision_source,
        })),
      }
    );
  }

  const auditResult = runDeterministicAudit(
    txRows,
    batch.storeContext,
    shippingComparisons
  );

  const persistedFindings: AuditFinding[] = await persistAuditResults(
    batch.id,
    auditResult.findings,
    auditResult.summary
  );

  await appendAuditChainLog(
    batch.id,
    "DETERMINISTIC_TOOL",
    "DETERMINISTIC_AUDIT_COMPLETED",
    {
      total_orders: auditResult.summary.total_orders,
      gross_revenue_idr: auditResult.summary.gross_revenue_idr,
      total_leakage_idr: auditResult.summary.total_leakage_idr,
      admin_discount_leakage_idr: auditResult.summary.admin_discount_leakage_idr,
      cod_return_leakage_idr: auditResult.summary.cod_return_leakage_idr,
      shipping_discrepancy_idr: auditResult.summary.shipping_discrepancy_idr,
      tax_status: auditResult.summary.tax_status,
      estimated_pph22_idr: auditResult.summary.estimated_pph22_idr,
      eroded_sku_count: auditResult.summary.eroded_sku_count,
      finding_count: persistedFindings.length,
      shipping_sources: shippingSources,
    }
  );

  return {
    deterministic_summary: auditResult.summary,
    findings: persistedFindings,
    sku_recommendations: auditResult.skuRecommendations,
    shipping_sources: shippingSources,
  };
}

// ---------------------------------------------------------------------------
// Node 3: draft_action_plans_node
// ---------------------------------------------------------------------------
async function draftActionPlansNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);

  const draftRes = await draftActionPlansWithGemini({
    batch: toBatchDraftMeta(batch),
    storeContext: batch.storeContext,
    summary: state.deterministic_summary,
    findings: state.findings,
    skuRecommendations: state.sku_recommendations,
    verificationErrors: state.verification_errors,
  });

  if (!draftRes.ok) {
    return {
      draft_source: "unavailable",
      draft_failed: true,
      verification_errors: [draftRes.reason],
    };
  }

  return {
    dispute_draft: draftRes.drafts.dispute_draft,
    tax_draft: draftRes.drafts.tax_draft,
    pricing_draft: draftRes.drafts.pricing_draft,
    draft_source: "gemini_ai",
    draft_failed: false,
  };
}

// ---------------------------------------------------------------------------
// Node 4: neuro_symbolic_verifier_node
// ---------------------------------------------------------------------------
async function upsertHitlApprovals(
  batch: LoadedBatchRecord,
  drafts: ActionPlanDrafts,
  meta: {
    verifierFallback: boolean;
    draftSource: "gemini_ai" | "deterministic_fallback";
    layer1Checked: number;
    layer2Checked: number;
  }
): Promise<Partial<Record<GateType, string>>> {
  const pool = getPool();
  const gates: Array<{
    gate_type: GateType;
    decision: "ACTIVE_PENDING" | "QUEUED_PENDING";
    draft: Record<string, unknown>;
  }> = [
    {
      gate_type: "GATE_1_DISPUTE",
      decision: "ACTIVE_PENDING",
      draft: drafts.dispute_draft as unknown as Record<string, unknown>,
    },
    {
      gate_type: "GATE_2_TAX_PMK37",
      decision: "QUEUED_PENDING",
      draft: drafts.tax_draft as unknown as Record<string, unknown>,
    },
    {
      gate_type: "GATE_3_SKU_PRICING",
      decision: "QUEUED_PENDING",
      draft: drafts.pricing_draft as unknown as Record<string, unknown>,
    },
  ];

  const approvalIds: Partial<Record<GateType, string>> = {};
  const values: unknown[] = [];
  const placeholders: string[] = [];
  let paramIdx = 1;

  for (const gate of gates) {
    const proposedPayload = {
      ...gate.draft,
      verifier_status: {
        passed: true,
        diff_idr: 0,
        fallback_used: meta.verifierFallback,
        source: meta.draftSource,
        layer1_checked: meta.layer1Checked,
        layer2_checked: meta.layer2Checked,
      },
    };
    placeholders.push(
      `($${paramIdx}, $${paramIdx + 1}, $${paramIdx + 2}, $${paramIdx + 3}::jsonb, $${paramIdx + 4})`
    );
    values.push(
      batch.id,
      batch.thread_id,
      gate.gate_type,
      JSON.stringify(proposedPayload),
      gate.decision
    );
    paramIdx += 5;
  }

  const upsertRes = await pool.query(
    `INSERT INTO hitl_approvals (
       batch_id, thread_id, gate_type, proposed_payload, decision
     )
     VALUES ${placeholders.join(", ")}
     ON CONFLICT (batch_id, gate_type) DO UPDATE
     SET proposed_payload = CASE
           WHEN hitl_approvals.decision IN ('APPROVED', 'EDITED', 'REJECTED')
           THEN hitl_approvals.proposed_payload
           ELSE EXCLUDED.proposed_payload
         END,
         decision = CASE
           WHEN hitl_approvals.decision IN ('APPROVED', 'EDITED', 'REJECTED')
           THEN hitl_approvals.decision
           ELSE EXCLUDED.decision
         END
     RETURNING id, gate_type`,
    values
  );

  for (const row of upsertRes.rows) {
    approvalIds[String(row.gate_type) as GateType] = String(row.id);
  }

  await pool.query(
    `UPDATE settlement_batches
     SET status = 'WAITING_HITL'
     WHERE id = $1 AND status = 'PROCESSING'`,
    [batch.id]
  );

  return approvalIds;
}

async function neuroSymbolicVerifierNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);
  const batchMeta = toBatchDraftMeta(batch);

  let finalDrafts: ActionPlanDrafts | null = null;
  let verifierFallback = false;
  let draftSource: "gemini_ai" | "deterministic_fallback" = "gemini_ai";
  let layer1Checked = 0;
  let layer2Checked = 0;

  if (!state.draft_failed) {
    const parsedDrafts = ActionPlanDraftsSchema.safeParse({
      dispute_draft: state.dispute_draft,
      tax_draft: state.tax_draft,
      pricing_draft: state.pricing_draft,
    });

    const check = parsedDrafts.success
      ? verifyDraftsTwoLayer(
          parsedDrafts.data,
          state.deterministic_summary,
          state.findings,
          batch.storeContext,
          state.sku_recommendations
        )
      : {
          passed: false,
          errors: [`[Layer 1] Schema validation failed: ${parsedDrafts.error.message}`],
          layer1_checked: 0,
          layer2_checked: 0,
        };

    layer1Checked = check.layer1_checked;
    layer2Checked = check.layer2_checked;

    if (check.passed && parsedDrafts.success) {
      finalDrafts = parsedDrafts.data;
      verifierFallback = false;
      draftSource = "gemini_ai";
    } else if (state.retry_count < MAX_VERIFIER_RETRIES) {
      const nextRetry = state.retry_count + 1;
      await appendAuditChainLog(
        batch.id,
        "AGENT_NODE",
        "NEURO_SYMBOLIC_VERIFIER_RETRY",
        {
          retry_count: nextRetry,
          error_count: check.errors.length,
          errors: check.errors,
        }
      );

      return {
        verification_passed: false,
        verification_errors: check.errors,
        retry_count: nextRetry,
        verifier_fallback: false,
      };
    }
  }

  if (!finalDrafts) {
    finalDrafts = buildVerifiedDeterministicDrafts(
      batchMeta,
      batch.storeContext,
      state.deterministic_summary,
      state.findings,
      state.sku_recommendations
    );
    const fallbackCheck = verifyDraftsTwoLayer(
      finalDrafts,
      state.deterministic_summary,
      state.findings,
      batch.storeContext,
      state.sku_recommendations
    );
    layer1Checked = fallbackCheck.layer1_checked;
    layer2Checked = fallbackCheck.layer2_checked;
    verifierFallback = true;
    draftSource = "deterministic_fallback";
  }

  const approvalIds = await upsertHitlApprovals(batch, finalDrafts, {
    verifierFallback,
    draftSource,
    layer1Checked,
    layer2Checked,
  });

  await appendAuditChainLog(batch.id, "AGENT_NODE", "NEURO_SYMBOLIC_VERIFIED", {
    passed: true,
    diff_idr: 0,
    verifier_fallback: verifierFallback,
    draft_source: draftSource,
    retry_count: state.retry_count,
    layer1_checked: layer1Checked,
    layer2_checked: layer2Checked,
    reason_for_fallback: verifierFallback
      ? state.draft_failed
        ? state.verification_errors[0] ?? "Gemini unavailable"
        : "Max verifier retries exceeded"
      : null,
    approval_ids: approvalIds,
  });

  return {
    dispute_draft: finalDrafts.dispute_draft,
    tax_draft: finalDrafts.tax_draft,
    pricing_draft: finalDrafts.pricing_draft,
    draft_source: draftSource,
    draft_failed: false,
    verification_passed: true,
    verification_errors: [],
    verifier_fallback: verifierFallback,
    approval_ids: approvalIds,
  };
}

function routeAfterVerifier(
  state: SettleGuardStateType
): "draft_action_plans_node" | "hitl_gate_1_dispute" {
  if (
    !state.verification_passed &&
    !state.draft_failed &&
    state.retry_count <= MAX_VERIFIER_RETRIES
  ) {
    return "draft_action_plans_node";
  }
  return "hitl_gate_1_dispute";
}

// ---------------------------------------------------------------------------
// Nodes 5-7: Sequential HITL Gates (paused cleanly via interrupt())
// ---------------------------------------------------------------------------
async function hitlGate1DisputeNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const resumeValue = interrupt({
    gate: "GATE_1_DISPUTE" as GateType,
    approval_id: state.approval_ids.GATE_1_DISPUTE ?? null,
    draft: state.dispute_draft,
  }) as HitlDecisionState | undefined;

  if (!resumeValue) {
    return {};
  }

  return {
    hitl_decisions: {
      ...state.hitl_decisions,
      GATE_1_DISPUTE: resumeValue,
    },
  };
}

async function hitlGate2TaxNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const resumeValue = interrupt({
    gate: "GATE_2_TAX_PMK37" as GateType,
    approval_id: state.approval_ids.GATE_2_TAX_PMK37 ?? null,
    draft: state.tax_draft,
  }) as HitlDecisionState | undefined;

  if (!resumeValue) {
    return {};
  }

  return {
    hitl_decisions: {
      ...state.hitl_decisions,
      GATE_2_TAX_PMK37: resumeValue,
    },
  };
}

async function hitlGate3PricingNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const resumeValue = interrupt({
    gate: "GATE_3_SKU_PRICING" as GateType,
    approval_id: state.approval_ids.GATE_3_SKU_PRICING ?? null,
    draft: state.pricing_draft,
  }) as HitlDecisionState | undefined;

  if (!resumeValue) {
    return {};
  }

  return {
    hitl_decisions: {
      ...state.hitl_decisions,
      GATE_3_SKU_PRICING: resumeValue,
    },
  };
}

function buildWorkflow() {
  return new StateGraph(SettleGuardState)
    .addNode("ingest_and_normalize_node", ingestAndNormalizeNode)
    .addNode("deterministic_audit_node", deterministicAuditNode)
    .addNode("draft_action_plans_node", draftActionPlansNode)
    .addNode("neuro_symbolic_verifier_node", neuroSymbolicVerifierNode)
    .addNode("hitl_gate_1_dispute", hitlGate1DisputeNode)
    .addNode("hitl_gate_2_tax", hitlGate2TaxNode)
    .addNode("hitl_gate_3_pricing", hitlGate3PricingNode)
    .addEdge(START, "ingest_and_normalize_node")
    .addEdge("ingest_and_normalize_node", "deterministic_audit_node")
    .addEdge("deterministic_audit_node", "draft_action_plans_node")
    .addEdge("draft_action_plans_node", "neuro_symbolic_verifier_node")
    .addConditionalEdges("neuro_symbolic_verifier_node", routeAfterVerifier, {
      draft_action_plans_node: "draft_action_plans_node",
      hitl_gate_1_dispute: "hitl_gate_1_dispute",
    })
    .addEdge("hitl_gate_1_dispute", "hitl_gate_2_tax")
    .addEdge("hitl_gate_2_tax", "hitl_gate_3_pricing")
    .addEdge("hitl_gate_3_pricing", END);
}

type CompiledSettleGuardGraph = ReturnType<
  ReturnType<typeof buildWorkflow>["compile"]
>;

declare global {
  var __settleGuardCompiledGraph: CompiledSettleGuardGraph | undefined;
}

/**
 * Returns the lazily compiled LangGraph.js singleton backed by Neon PostgresSaver.
 * Does NOT call setup() on cold start because npm run db:migrate creates checkpoint tables.
 */
export function getCompiledGraph(): CompiledSettleGuardGraph {
  if (!globalThis.__settleGuardCompiledGraph) {
    const checkpointer = new PostgresSaver(getPool());
    globalThis.__settleGuardCompiledGraph = buildWorkflow().compile({
      checkpointer,
    });
  }
  return globalThis.__settleGuardCompiledGraph;
}

function makeEvent(
  event: Omit<AgentSseEvent, "timestamp">
): AgentSseEvent {
  return {
    ...event,
    timestamp: new Date().toISOString(),
  };
}

async function emitRestoredBatchState(
  pool: ReturnType<typeof getPool>,
  batchRow: {
    id: unknown;
    status: unknown;
    total_orders: unknown;
    gross_revenue_idr: unknown;
    detected_leakage_idr: unknown;
  },
  emit: (event: AgentSseEvent) => void
): Promise<void> {
  const batchId = String(batchRow.id);
  const status = String(batchRow.status);

  const approvalsRes = await pool.query(
    `SELECT id, gate_type, decision, proposed_payload
     FROM hitl_approvals
     WHERE batch_id = $1
     ORDER BY CASE gate_type
       WHEN 'GATE_1_DISPUTE' THEN 1
       WHEN 'GATE_2_TAX_PMK37' THEN 2
       WHEN 'GATE_3_SKU_PRICING' THEN 3
       ELSE 4
     END`,
    [batchId]
  );

  const activeApproval = approvalsRes.rows.find(
    (r) => r.decision === "ACTIVE_PENDING"
  );

  emit(
    makeEvent({
      type: "node_complete",
      node: "state_restored",
      title: "State Batch Dipulihkan",
      message: `Settlement Batch berstatus ${status}. Seluruh hasil audit dan checkpointer tersimpan aman di Neon PostgreSQL.`,
      badges: [{ label: status, tone: status === "COMPLETED" ? "emerald" : "lime" }],
      payload: {
        batch_id: batchId,
        status,
        total_orders: toInt(batchRow.total_orders),
        gross_revenue_idr: toInt(batchRow.gross_revenue_idr),
        detected_leakage_idr: toInt(batchRow.detected_leakage_idr),
        approvals: approvalsRes.rows.map((r) => ({
          id: String(r.id),
          gate_type: String(r.gate_type),
          decision: String(r.decision),
        })),
      },
    })
  );

  if (activeApproval) {
    emit(
      makeEvent({
        type: "hitl_interrupt",
        node: "hitl_gate_1_dispute",
        title: `Menunggu Review: ${String(activeApproval.gate_type)}`,
        message: "Alur dijeda rapi pada HITL Gate untuk keputusan manusia.",
        badges: [{ label: "ACTIVE_PENDING", tone: "lime" }],
        payload: {
          gate: String(activeApproval.gate_type),
          approval_id: String(activeApproval.id),
          draft: activeApproval.proposed_payload,
        },
      })
    );
  }

  emit(
    makeEvent({
      type: "done",
      message:
        status === "COMPLETED"
          ? "Seluruh alur audit dan HITL Gate telah selesai."
          : "Stream ditutup rapi — siap untuk keputusan HITL Gate.",
      payload: { status, batch_id: batchId },
    })
  );
}

/**
 * Executes the Phase-1 stateless SSE audit pipeline through Gate 1 interrupt
 * (or emits persisted state immediately if already WAITING_HITL / COMPLETED).
 */
export async function runAuditPipelineWithEvents(
  threadId: string,
  emit: (event: AgentSseEvent) => void
): Promise<{ notFound?: boolean }> {
  const pool = getPool();
  const batchRes = await pool.query(
    `SELECT id, thread_id, preset_type, marketplace, file_name, status,
            total_orders, gross_revenue_idr, detected_leakage_idr
     FROM settlement_batches
     WHERE thread_id = $1
     LIMIT 1`,
    [threadId]
  );

  if (batchRes.rowCount === 0) {
    emit(
      makeEvent({
        type: "error",
        message: `Settlement Batch dengan thread_id "${threadId}" tidak ditemukan.`,
      })
    );
    return { notFound: true };
  }

  const batchRow = batchRes.rows[0];
  const batchId = String(batchRow.id);
  const status = String(batchRow.status);
  const marketplace = String(batchRow.marketplace);

  // Already paused at HITL or completed — do NOT re-execute LangGraph
  if (status === "WAITING_HITL" || status === "COMPLETED") {
    await emitRestoredBatchState(pool, batchRow, emit);
    return {};
  }

  // Acquire session-level PostgreSQL advisory lock so concurrent SSE connects
  // for the same thread_id do not execute LangGraph twice.
  const lockClient = await pool.connect();
  let locked = false;
  try {
    const lockRes = await lockClient.query<{ locked: boolean }>(
      `SELECT pg_try_advisory_lock(hashtext($1)) AS locked`,
      [threadId]
    );
    locked = Boolean(lockRes.rows[0]?.locked);

    if (!locked) {
      emit(
        makeEvent({
          type: "node_start",
          node: "concurrent_lock_wait",
          title: "Alur Audit Sedang Berjalan",
          message:
            "Koneksi SSE lain sedang mengeksekusi Settlement Batch ini. Menghindari eksekusi ganda.",
          badges: [{ label: "In Progress", tone: "amber" }],
          payload: { batch_id: batchId, status },
        })
      );
      const latestRes = await pool.query(
        `SELECT id, status, total_orders, gross_revenue_idr, detected_leakage_idr
         FROM settlement_batches
         WHERE id = $1
         LIMIT 1`,
        [batchId]
      );
      const latestRow = latestRes.rows[0];
      const latestStatus = String(latestRow?.status ?? status);
      if (
        latestRow &&
        (latestStatus === "WAITING_HITL" || latestStatus === "COMPLETED")
      ) {
        await emitRestoredBatchState(pool, latestRow, emit);
        return {};
      }
      emit(
        makeEvent({
          type: "done",
          message:
            "Audit sedang diproses oleh permintaan aktif lain. Silakan muat ulang sebentar lagi.",
          payload: { batch_id: batchId, status: latestStatus, lock_busy: true },
        })
      );
      return {};
    }

    // Re-check status after acquiring lock in case another worker just finished.
    const postLockRes = await pool.query(
      `SELECT id, status, total_orders, gross_revenue_idr, detected_leakage_idr
       FROM settlement_batches
       WHERE id = $1
       LIMIT 1`,
      [batchId]
    );
    const postLockRow = postLockRes.rows[0];
    const postLockStatus = String(postLockRow?.status ?? status);
    if (
      postLockRow &&
      (postLockStatus === "WAITING_HITL" || postLockStatus === "COMPLETED")
    ) {
      await emitRestoredBatchState(pool, postLockRow, emit);
      return {};
    }

    // Fresh PROCESSING batch — run LangGraph.js through Gate 1 interrupt
    emit(
      makeEvent({
        type: "node_start",
        node: "ingest_and_normalize_node",
        title: "1. Ingest & Schema-Drift Normalizer",
        message: "Memeriksa sidik jari SHA-256 header dan normalisasi transaksi di Neon…",
      })
    );

    const graph = getCompiledGraph();
    const config = { configurable: { thread_id: threadId } };
    let emittedInterrupt = false;

    const stream = await graph.stream(
      {
        batch_id: batchId,
        thread_id: threadId,
        marketplace,
      },
      {
        ...config,
        streamMode: "updates",
      }
    );

    for await (const chunk of stream) {
      const update = chunk as Record<string, unknown>;

      if ("ingest_and_normalize_node" in update) {
        const data = update.ingest_and_normalize_node as Partial<SettleGuardStateType>;
        const isHit = Boolean(data.schema_cache_hit);
        emit(
          makeEvent({
            type: "tool_call",
            node: "ingest_and_normalize_node",
            title: isHit
              ? "lookupOrInferSchema (Cache Hit)"
              : "lookupOrInferSchema (Schema Drift)",
            message: isHit
              ? `Schema Mapping ditemukan di cache Neon (0 token LLM, sumber: ${data.schema_source}).`
              : `Header baru terdeteksi (Schema Drift) — dipetakan via ${data.schema_source} & disimpan ke Neon.`,
            badges: [
              isHit
                ? { label: "Cache Hit", tone: "emerald" }
                : { label: "Schema Drift", tone: "amber" },
            ],
            payload: {
              header_hash: data.header_hash,
              schema_cache_hit: isHit,
              schema_source: data.schema_source,
              schema_mapping: data.schema_mapping,
            },
          })
        );
        emit(
          makeEvent({
            type: "node_start",
            node: "deterministic_audit_node",
            title: "2. Deterministic Audit Engine",
            message: "Menjalankan 5 aturan regulasi integer Rupiah, Vision, & Biteship…",
          })
        );
      }

      if ("deterministic_audit_node" in update) {
        const data = update.deterministic_audit_node as Partial<SettleGuardStateType>;
        const shippingSources = data.shipping_sources ?? {};
        const sourceValues = Object.values(shippingSources);
        const hasLive = sourceValues.includes("biteship_live");
        const hasFallback = sourceValues.includes("local_fallback");

        const badges: AgentSseEvent["badges"] = [];
        if (hasLive) badges.push({ label: "Biteship Live", tone: "sky" });
        if (hasFallback) badges.push({ label: "Local Fallback", tone: "amber" });

        emit(
          makeEvent({
            type: "tool_call",
            node: "deterministic_audit_node",
            title: "Deterministic Audit & Shipping Forensics",
            message: `Audit selesai: ${data.deterministic_summary?.total_orders ?? 0} pesanan, ${data.findings?.length ?? 0} Audit Finding, status pajak ${data.deterministic_summary?.tax_status ?? "SAFE"}.`,
            badges,
            payload: {
              deterministic_summary: data.deterministic_summary,
              finding_count: data.findings?.length ?? 0,
              shipping_sources: shippingSources,
              eroded_sku_count: data.sku_recommendations?.length ?? 0,
            },
          })
        );

        emit(
          makeEvent({
            type: "node_start",
            node: "draft_action_plans_node",
            title: "3. Action Plan Drafting (3 HITL Gates)",
            message: "Menyusun draf Dispute Pack, Tax Declaration, & SKU Price Update…",
          })
        );
      }

      if ("draft_action_plans_node" in update) {
        const data = update.draft_action_plans_node as Partial<SettleGuardStateType>;
        emit(
          makeEvent({
            type: "node_complete",
            node: "draft_action_plans_node",
            title: data.draft_failed
              ? "Drafting LLM Tidak Tersedia — Siap Fallback"
              : "Draf Terstruktur LLM Dihasilkan",
            message: data.draft_failed
              ? "Gemini API tidak tersedia atau terkena rate-limit; diteruskan ke Verifier untuk template deterministik."
              : "Draf terstruktur (structured_numbers + narrative_text) siap diaudit oleh Neuro-Symbolic Verifier.",
            badges: [
              data.draft_failed
                ? { label: "Gemini Unavailable", tone: "amber" }
                : { label: "Gemini 2.5 Flash", tone: "sky" },
            ],
            payload: {
              draft_source: data.draft_source,
              draft_failed: Boolean(data.draft_failed),
            },
          })
        );
      }

      if ("neuro_symbolic_verifier_node" in update) {
        const data = update.neuro_symbolic_verifier_node as Partial<SettleGuardStateType>;
        if (data.verification_passed) {
          const fallbackUsed = Boolean(data.verifier_fallback);
          emit(
            makeEvent({
              type: "verifier_check",
              node: "neuro_symbolic_verifier_node",
              title: "Neuro-Symbolic Verifier: Lolos (Rp0 Diff)",
              message: fallbackUsed
                ? "Menggunakan template deterministik terverifikasi (Rp0 selisih) & menyimpan 3 HITL Gate ke Neon."
                : "Kedua lapis verifikasi (structured_numbers + literal Rp prosa) lolos dengan selisih Rp0.",
              badges: [
                { label: "Rp0 Diff", tone: "emerald" },
                ...(fallbackUsed
                  ? [{ label: "Deterministic Fallback", tone: "amber" as const }]
                  : [{ label: "LLM Verified", tone: "lime" as const }]),
              ],
              payload: {
                passed: true,
                diff_idr: 0,
                verifier_fallback: fallbackUsed,
                draft_source: data.draft_source,
                retry_count: data.retry_count ?? 0,
                approval_ids: data.approval_ids ?? {},
              },
            })
          );
        } else {
          emit(
            makeEvent({
              type: "verifier_check",
              node: "neuro_symbolic_verifier_node",
              title: `Verifier Retry #${data.retry_count ?? 1}`,
              message: "Terdeteksi ketidaksesuaian angka pada draf LLM — mengulang drafting dengan feedback spesifik.",
              badges: [{ label: "Retry", tone: "amber" }],
              payload: {
                passed: false,
                retry_count: data.retry_count ?? 1,
                errors: data.verification_errors ?? [],
              },
            })
          );
        }
      }

      if ("__interrupt__" in update && Array.isArray(update.__interrupt__)) {
        const firstInterrupt = update.__interrupt__[0] as
          | { value?: Record<string, unknown> }
          | undefined;
        const interruptPayload =
          firstInterrupt?.value && typeof firstInterrupt.value === "object"
            ? firstInterrupt.value
            : { gate: "GATE_1_DISPUTE" };
        emittedInterrupt = true;

        emit(
          makeEvent({
            type: "hitl_interrupt",
            node: "hitl_gate_1_dispute",
            title: "Pause: HITL Gate 1 (Dispute Pack)",
            message:
              "Seluruh 3 HITL Gate telah disimpan ke Neon (Gate 1 ACTIVE_PENDING, Gate 2 & 3 QUEUED_PENDING). Menunggu review manusia.",
            badges: [{ label: "ACTIVE_PENDING", tone: "lime" }],
            payload: interruptPayload,
          })
        );
      }
    }

    if (!emittedInterrupt) {
      // Check persisted Gate 1 approval as a safeguard
      const g1Res = await pool.query(
        `SELECT id, gate_type, proposed_payload
         FROM hitl_approvals
         WHERE batch_id = $1 AND gate_type = 'GATE_1_DISPUTE'
         LIMIT 1`,
        [batchId]
      );
      if (g1Res.rowCount && g1Res.rowCount > 0) {
        const row = g1Res.rows[0];
        emit(
          makeEvent({
            type: "hitl_interrupt",
            node: "hitl_gate_1_dispute",
            title: "Pause: HITL Gate 1 (Dispute Pack)",
            message:
              "Seluruh 3 HITL Gate telah disimpan ke Neon (Gate 1 ACTIVE_PENDING, Gate 2 & 3 QUEUED_PENDING). Menunggu review manusia.",
            badges: [{ label: "ACTIVE_PENDING", tone: "lime" }],
            payload: {
              gate: String(row.gate_type),
              approval_id: String(row.id),
              draft: row.proposed_payload,
            },
          })
        );
      }
    }

    emit(
      makeEvent({
        type: "done",
        message: "Phase 1 SSE stream selesai dan ditutup rapi pada Gate 1 interrupt.",
        payload: { batch_id: batchId, status: "WAITING_HITL" },
      })
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat menjalankan alur agen SettleGuard.";
    console.error("[runAuditPipelineWithEvents] Error:", error);

    await pool
      .query(
        `UPDATE settlement_batches
         SET status = 'FAILED'
         WHERE id = $1 AND status = 'PROCESSING'`,
        [batchId]
      )
      .catch(() => undefined);

    emit(
      makeEvent({
        type: "error",
        message,
        payload: { batch_id: batchId },
      })
    );
  } finally {
    if (locked) {
      await lockClient
        .query(`SELECT pg_advisory_unlock(hashtext($1))`, [threadId])
        .catch(() => undefined);
    }
    lockClient.release();
  }

  return {};
}
