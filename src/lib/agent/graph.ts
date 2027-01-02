import { checkGrounding } from "./verifier";
import { Command, END, interrupt, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { getPool } from "@/lib/db/pool";
import {
  CANONICAL_HEADER_HASH, CANONICAL_HEADERS,
  SYNTHETIC_EVIDENCE_META,
} from "@/lib/demo/bundles";
import {
  SettlementTransactionInputSchema,
  DeterministicSummarySchema,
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
  jury: boolean;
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
            store_context, status, owner_hash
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
    jury: String(row.owner_hash).startsWith("jury:"),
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

async function ingestAndNormalizeNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);
  const headers =
    batch.rawIngest?.headers && batch.rawIngest.headers.length > 0
      ? batch.rawIngest.headers
      : [...CANONICAL_HEADERS];

  const lookup = batch.jury ? {
    mapping: Object.fromEntries(CANONICAL_HEADERS.map(field => [field, field])),
    headerHash: CANONICAL_HEADER_HASH, source: "system_seed" as const, cacheHit: false, fallbackUsed: false,
  } : await lookupOrInferSchema(headers, batch.marketplace);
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

  const plan = ["biaya admin dan retur COD", "omzet tahunan", "margin produk"];
  if (batch.rawIngest?.evidence_images?.length) plan.splice(1, 0, "foto resi dan tarif kurir");
  await appendAuditChainLog(batch.id, "AGENT_NODE", "SCHEMA_NORMALIZED", {
    plan, mapping: lookup.mapping, thread_id: batch.thread_id, mapping_version: "aliases-v1",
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
    plan,
    schema_mapping: lookup.mapping,
    schema_cache_hit: lookup.cacheHit,
    schema_source: lookup.source,
    header_hash: lookup.headerHash,
  };
}

async function deterministicAuditNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);
  const pool = getPool();

  const txRes = await pool.query(
    `SELECT id, marketplace, order_id, sku_code, tx_date::text, quantity,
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

  if (!txRows.length || txRows.length > 200) throw new Error("Invalid transaction count");
  for (const tx of txRows) SettlementTransactionInputSchema.parse(tx);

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

  const rawEvidenceByUrl = new Map<string, EvidenceImageRef>();
  const rawEvidenceByTracking = new Map<string, EvidenceImageRef>();
  for (const img of rawEvidenceImages) {
    if (img.url) {
      rawEvidenceByUrl.set(img.url, img);
    }
    if (img.tracking_number?.trim()) {
      rawEvidenceByTracking.set(img.tracking_number.trim().toUpperCase(), img);
    }
  }

  const candidates = await Promise.all(
    evidenceTxs.map(async (tx): Promise<ShippingComparisonInput | null> => {
      const imageUrl = tx.evidence_image_url as string;
      const synthetic = SYNTHETIC_EVIDENCE_META[imageUrl];
      const rawRef =
        (tx.tracking_number
          ? rawEvidenceByTracking.get(tx.tracking_number.trim().toUpperCase())
          : undefined) ?? rawEvidenceByUrl.get(imageUrl);
      const evidence =
        preExtractedEvidence.get(imageUrl) ??
        (await extractWeighingEvidence(imageUrl, {
          tracking_number:
            rawRef?.tracking_number ??
            tx.tracking_number ??
            synthetic?.tracking_number,
          actual_weight_gram:
            rawRef?.actual_weight_gram ?? synthetic?.actual_weight_gram,
          confidence: rawRef?.confidence ?? synthetic?.confidence,
        }));

      const origin = tx.origin_city ?? synthetic?.origin_city;
      const destination = tx.destination_city ?? synthetic?.destination_city;
      const courier = tx.courier ?? synthetic?.courier;
      const weightGram = evidence.weight_gram;
      if (!origin || !destination || !courier || !weightGram || !tx.tracking_number ||
          evidence.tracking_number.trim().toUpperCase() !== tx.tracking_number.trim().toUpperCase()) {
        visionSources[tx.order_id] = "inconclusive";
        return null;
      }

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

  const shippingComparisons = candidates.filter((item): item is ShippingComparisonInput => item !== null);
  if (candidates.length > 0) {
    await appendAuditChainLog(
      batch.id,
      "DETERMINISTIC_TOOL",
      "SHIPPING_FORENSICS_CHECK",
      {
        checked_count: shippingComparisons.length,
        inconclusive_count: candidates.length - shippingComparisons.length,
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

  DeterministicSummarySchema.parse(auditResult.summary);
  const persistedFindings: AuditFinding[] = await persistAuditResults(
    batch.id,
    auditResult.findings,
    auditResult.summary
  );

  return {
    deterministic_summary: auditResult.summary,
    findings: persistedFindings,
    sku_recommendations: auditResult.skuRecommendations,
    shipping_sources: shippingSources,
  };
}

async function draftActionPlansNode(
  state: SettleGuardStateType
): Promise<Partial<SettleGuardStateType>> {
  const batch = await loadBatchById(state.batch_id);

  if (batch.jury) return { draft_source: "unavailable", draft_failed: true, verification_errors: ["Simulasi deterministik"] };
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

async function publishHitlApprovals(
  batch: LoadedBatchRecord,
  drafts: ActionPlanDrafts,
  meta: {
    evidenceIds: string[];
    retryCount: number;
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
      ...(gate.gate_type !== "GATE_3_SKU_PRICING" && { store_profile: {
        store_name: batch.storeContext.store_name, owner_name: batch.storeContext.owner_name,
        fictional_npwp: batch.storeContext.fictional_npwp, address: batch.storeContext.address,
      } }),
      rule_version: "sg-idr-v1",
      evidence_ids: meta.evidenceIds,
      narrative_source: "deterministic_template",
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

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const batchLock = await client.query(
      "SELECT id FROM settlement_batches WHERE id=$1 AND status='PROCESSING' FOR UPDATE", [batch.id]);
    if (!batchLock.rowCount) throw new Error("Batch no longer processing");
    const inserted = await client.query(
      `INSERT INTO hitl_approvals (batch_id, thread_id, gate_type, proposed_payload, decision)
       VALUES ${placeholders.join(", ")} RETURNING id, gate_type`, values);
    for (const row of inserted.rows) {
      approvalIds[row.gate_type as GateType] = row.id;
    }
    await client.query("UPDATE settlement_batches SET status='WAITING_HITL' WHERE id=$1", [batch.id]);
    await appendAuditChainLog(batch.id, "AGENT_NODE", "NEURO_SYMBOLIC_VERIFIED", {
      passed: true, diff_idr: 0, verifier_fallback: meta.verifierFallback,
      model: meta.draftSource === "gemini_ai" ? process.env.GEMINI_MODEL || "gemini-2.5-flash" : null,
      draft_source: meta.draftSource, layer1_checked: meta.layer1Checked,
      layer2_checked: meta.layer2Checked, approval_ids: approvalIds,
      retry_count: meta.retryCount, rule_version: "sg-idr-v1",
    }, client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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

    const grounded = buildVerifiedDeterministicDrafts(batchMeta, batch.storeContext,
      state.deterministic_summary, state.findings, state.sku_recommendations);
    if (parsedDrafts.success && !checkGrounding(parsedDrafts.data, grounded)) {
      check.errors.push("Unsupported narrative or reference");
    }
    if (check.passed && !check.errors.length && parsedDrafts.success) {
      finalDrafts = grounded;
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
          errors: ["Draft validation mismatch"],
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
    if (!fallbackCheck.passed) throw new Error("Deterministic verification failed");
    layer1Checked = fallbackCheck.layer1_checked;
    layer2Checked = fallbackCheck.layer2_checked;
    verifierFallback = true;
    draftSource = "deterministic_fallback";
  }

  const approvalIds = await publishHitlApprovals(batch, finalDrafts, {
    evidenceIds: state.findings.map(f => f.id),
    retryCount: state.retry_count,
    verifierFallback,
    draftSource,
    layer1Checked,
    layer2Checked,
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

// Sequential HITL gates pause cleanly via interrupt() for cross-request resume.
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
      title: "Data pengecekan dimuat",
      message: `Status sesi: ${status === "COMPLETED" ? "Selesai" : status === "WAITING_HITL" ? "Menunggu persetujuan Anda" : status}. Seluruh hasil pengecekan sudah tersimpan.`,
      badges: [{ label: status === "COMPLETED" ? "Selesai" : "Tersimpan", tone: status === "COMPLETED" ? "lime" : "neutral" }],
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
        node: [...gateNodes].find(([, gate]) => gate === activeApproval.gate_type)?.[0],
        title: "Menunggu persetujuan Anda",
        message: "Pengecekan dijeda sampai Anda meninjau dan menyetujui langkah yang sedang aktif.",
        badges: [{ label: "Menunggu Anda", tone: "lime" }],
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
          : "Stream ditutup rapi, siap untuk keputusan HITL Gate.",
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
  emit: (event: AgentSseEvent) => void,
  owner: string
): Promise<{ notFound?: boolean }> {
  const pool = getPool();
  const batchRes = await pool.query(
    `SELECT id, thread_id, preset_type, marketplace, file_name, status,
            total_orders, gross_revenue_idr, detected_leakage_idr
     FROM settlement_batches
     WHERE thread_id = $1 AND owner_hash = $2
     LIMIT 1`,
    [threadId, owner]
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

  if (status === "FAILED") {
    emit(makeEvent({ type: "error", message: "Audit gagal. Periksa laporan lalu unggah ulang." }));
    return {};
  }
  // Already paused at HITL or completed: do not re-execute LangGraph.
  if (status === "WAITING_HITL" || status === "COMPLETED") {
    await reconcileGates(threadId, owner);
    await emitRestoredBatchState(pool, batchRow, emit);
    return {};
  }

  // Acquire transaction-level PostgreSQL advisory lock so concurrent SSE connects
  // for the same thread_id do not execute LangGraph twice.
  const lockClient = await pool.connect();
  let locked = false;
  try {
    await lockClient.query("BEGIN");
    const lockRes = await lockClient.query<{ locked: boolean }>(
      `SELECT pg_try_advisory_xact_lock(hashtext($1)) AS locked`,
      [threadId]
    );
    locked = Boolean(lockRes.rows[0]?.locked);

    if (!locked) {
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
      if (latestStatus !== "PROCESSING") {
        emit(makeEvent({ type: "error", message: "Pengecekan tidak dapat dilanjutkan." }));
        return {};
      }
      emit(
        makeEvent({
          type: "waiting",
          node: "concurrent_lock_wait",
          message: "Pengecekan masih berjalan di jendela lain. Menunggu hasil…",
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

    if (postLockStatus !== "PROCESSING") throw new Error("Batch is not active");
    // Run fresh PROCESSING batch through the Gate 1 interrupt.
    emit(
      makeEvent({
        type: "node_start",
        node: "ingest_and_normalize_node",
        title: "1. Membaca laporan penjualan",
        message: "Memeriksa susunan kolom laporan dan menyiapkan data pesanan…",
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
              ? "Format kolom dikenali otomatis"
              : "Format kolom baru berhasil dibaca",
            message: isHit
              ? "Susunan kolom sudah pernah dikenali, jadi data langsung dibaca tanpa menunggu lama."
              : "Susunan kolom berbeda dari format standar, tetapi berhasil dipetakan dan disimpan otomatis.",
            badges: [
              isHit
                ? { label: "Format Dikenali", tone: "lime" }
                : { label: "Format Baru", tone: "neutral" },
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
            title: "2. Menghitung potongan dan selisih",
            message: `Pemeriksaan laporan mencakup ${data.plan?.join(", ")}.`,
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
        if (hasLive) badges.push({ label: "Tarif Kurir Aktif", tone: "lime" });
        if (hasFallback) badges.push({ label: "Tarif Acuan Lokal", tone: "neutral" });

        emit(
          makeEvent({
            type: "tool_call",
            node: "deterministic_audit_node",
            title: "Perhitungan selisih selesai",
            message: `Ditemukan ${data.findings?.length ?? 0} temuan dari ${data.deterministic_summary?.total_orders ?? 0} pesanan.`,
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
            title: "3. Menyiapkan draf dokumen",
            message: "Menyusun Surat Klaim, Surat Pernyataan Pajak, dan rekomendasi harga baru…",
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
              ? "Draf otomatis disiapkan dari angka asli"
              : "Draf dokumen selesai disusun",
            message: data.draft_failed
              ? "Menyiapkan format surat standar yang seluruh angkanya diambil langsung dari hasil perhitungan."
              : "Draf siap dicocokkan ulang dengan angka asli agar tidak ada salah tulis.",
            badges: [
              data.draft_failed
                ? { label: "Format Standar", tone: "neutral" }
                : { label: "Draf Siap", tone: "lime" },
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
              title: "Angka terverifikasi (Selisih Rp0)",
              message: fallbackUsed
                ? "Seluruh angka diambil langsung dari hasil perhitungan asli dengan selisih Rp0."
                : "Setiap angka pada draf sudah dicocokkan ulang dengan hasil perhitungan asli (selisih Rp0).",
              badges: [
                { label: "Selisih Rp0", tone: "lime" },
                ...(fallbackUsed
                  ? [{ label: "Format Terverifikasi", tone: "neutral" as const }]
                  : [{ label: "Cocok 100%", tone: "neutral" as const }]),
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
              title: `Pemeriksaan ulang #${data.retry_count ?? 1}`,
              message: "Ada angka yang belum cocok pada draf. Sistem sedang memperbaiki agar selisihnya kembali Rp0.",
              badges: [{ label: "Periksa Ulang", tone: "neutral" }],
              payload: {
                passed: false,
                retry_count: data.retry_count ?? 1,
                error_count: data.verification_errors?.length ?? 0,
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
            title: "Siap ditinjau: 3 langkah persetujuan",
            message:
              "Selesai dihitung. Mulai dari Langkah 1 (Surat Klaim Marketplace), lalu lanjut ke Pajak dan Harga Produk.",
            badges: [{ label: "Siap Ditinjau", tone: "lime" }],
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
            title: "Siap ditinjau: 3 langkah persetujuan",
            message:
              "Selesai dihitung. Mulai dari Langkah 1 (Surat Klaim Marketplace), lalu lanjut ke Pajak dan Harga Produk.",
            badges: [{ label: "Siap Ditinjau", tone: "lime" }],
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
        message: "Perhitungan selesai. 3 langkah persetujuan siap ditinjau.",
        payload: { batch_id: batchId, status: "WAITING_HITL" },
      })
    );
  } catch {
    const message = "Audit gagal. Periksa data lalu coba kembali.";
    console.error("audit_failed", { threadId });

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
    await lockClient.query("ROLLBACK").catch(() => undefined);
    lockClient.release();
  }

  return {};
}

const gateNodes = new Map<string, GateType>([
  ["hitl_gate_1_dispute", "GATE_1_DISPUTE"],
  ["hitl_gate_2_tax", "GATE_2_TAX_PMK37"],
  ["hitl_gate_3_pricing", "GATE_3_SKU_PRICING"],
]);

// Only mirror committed decisions into the checkpoint. No financial writes here.
export async function reconcileGates(threadId: string, owner: string | null) {
  if (!owner) return false;
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const lock = await client.query("SELECT pg_try_advisory_xact_lock(hashtext($1)) AS held", [threadId]);
    if (!lock.rows[0].held) return false;
    const decisions = await client.query(
      `SELECT a.* FROM hitl_approvals a JOIN settlement_batches b ON b.id=a.batch_id
       WHERE b.thread_id=$1 AND b.owner_hash=$2 AND a.thread_id=b.thread_id
       AND b.status IN ('WAITING_HITL','COMPLETED') AND a.decision_hash IS NOT NULL
       AND a.decision IN ('APPROVED','EDITED','REJECTED')`, [threadId, owner]);
    const graph = getCompiledGraph();
    const config = { configurable: { thread_id: threadId } };
    let resumed = false;
    for (let i = 0; i < decisions.rows.length; i++) {
      const snapshot = await graph.getState(config);
      const gate = gateNodes.get(snapshot.next?.[0]);
      if (!gate || !snapshot.values?.verification_passed || snapshot.values.thread_id !== threadId) break;
      const row = decisions.rows.find(r => r.gate_type === gate && r.batch_id === snapshot.values.batch_id &&
        r.id === snapshot.values.approval_ids?.[gate]);
      if (!row) break;
      const { decision, final_payload, human_override_diff, reviewer_note } = row;
      await graph.invoke(new Command({ resume: { decision, final_payload, human_override_diff, reviewer_note } }), config);
      resumed = true;
    }
    return resumed;
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
  }
}
