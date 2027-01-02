import { cookies } from "next/headers";
import { workspaceAccess } from "@/lib/session";
import { reviewFields } from "@/lib/hitl/proposal";
import { notFound } from "next/navigation";
import {
  WorkspaceShell,
  type WorkspaceBatchMeta,
  type WorkspaceRawIngestMeta,
} from "@/components/workspace/WorkspaceShell";
import { getPool } from "@/lib/db/pool";
import {
  stripIngestContext,
  type AuditFinding,
  type BatchStatus,
  type DeterministicSummary,
  type GateType,
  type HitlApproval,
  type HitlDecision,
  type PresetType,
  type SettlementTransaction,
  type SkuPriceUpdate,
  type TransactionMarketplace,
} from "@/lib/domain/types";
import { evaluateTaxThresholdRadar } from "@/lib/rules/audit-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

export default async function WorkspaceBatchPage(context: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await context.params;
  const pool = getPool();

  const { scope, role } = await workspaceAccess(await cookies());
  if (!scope) notFound();
  const batchRes = await pool.query(
    `SELECT id, thread_id, preset_type, store_id, store_name, marketplace, file_name,
            store_context, total_orders, gross_revenue_idr, detected_leakage_idr,
            status, created_at
     FROM settlement_batches
     WHERE thread_id = $1 AND owner_hash = $2
     LIMIT 1`,
    [threadId, scope]
  );

  if (batchRes.rowCount === 0) {
    notFound();
  }

  const batchRow = batchRes.rows[0];
  const storeContext = stripIngestContext(batchRow.store_context);
  const rawIngestSource =
    batchRow.store_context &&
    typeof batchRow.store_context === "object" &&
    "_ingest" in batchRow.store_context
      ? (batchRow.store_context._ingest as {
          headers?: string[];
          raw_rows?: unknown[];
          manual_photo?: { order_id: string; url: string };
          evidence_images?: Array<{ file_name: string; url: string }>;
          canonical_ready?: boolean;
        })
      : null;

  const rawIngest: WorkspaceRawIngestMeta | null = rawIngestSource
    ? {
        headers: Array.isArray(rawIngestSource.headers)
          ? rawIngestSource.headers
          : undefined,
        manualPhoto: rawIngestSource.manual_photo,
        raw_rows_count: Array.isArray(rawIngestSource.raw_rows)
          ? rawIngestSource.raw_rows.length
          : 0,
        evidence_images_count: Array.isArray(rawIngestSource.evidence_images)
          ? rawIngestSource.evidence_images.length
          : 0,
        canonical_ready: Boolean(rawIngestSource.canonical_ready),
      }
    : null;

  const [txRes, findingsRes, hitlRes, skuUpdatesRes] = await Promise.all([
    pool.query(
      `SELECT id, batch_id, marketplace, order_id, sku_code, tx_date::text, quantity,
              gross_amount_idr, cogs_idr, cogs_estimated, admin_fee_idr,
              shipping_charged_idr, net_payout_idr, is_cod_return,
              tracking_number, courier, origin_city, destination_city,
              billed_weight_gram, evidence_image_url
       FROM settlement_transactions
       WHERE batch_id = $1
       ORDER BY tx_date ASC, order_id ASC`,
      [batchRow.id]
    ),
    pool.query(
      `SELECT id, batch_id, transaction_id, finding_type,
              expected_amount_idr, actual_amount_idr, discrepancy_idr,
              regulation_ref, confidence_score, details, created_at
       FROM audit_findings
       WHERE batch_id = $1
       ORDER BY created_at ASC, id ASC`,
      [batchRow.id]
    ),
    pool.query(
      `SELECT id, batch_id, thread_id, gate_type, proposal_version, idempotency_key,
              proposed_payload, final_payload, human_override_diff,
              decision, reviewer_note, generated_artifact_url,
              resolved_at, created_at
       FROM hitl_approvals
       WHERE batch_id = $1
       ORDER BY CASE gate_type
         WHEN 'GATE_1_DISPUTE' THEN 1
         WHEN 'GATE_2_TAX_PMK37' THEN 2
         ELSE 3
       END ASC`,
      [batchRow.id]
    ),
    pool.query(
      `SELECT id, batch_id, approval_id, sku_code, current_price_idr,
              cogs_idr, current_margin_bps, recommended_price_idr,
              approved_price_idr, projected_margin_bps, created_at
       FROM sku_price_updates
       WHERE batch_id = $1
       ORDER BY sku_code ASC`,
      [batchRow.id]
    ),
  ]);

  const transactions: SettlementTransaction[] = txRes.rows.map((tx) => ({
    id: String(tx.id),
    batch_id: String(tx.batch_id ?? batchRow.id),
    marketplace: String(tx.marketplace) as TransactionMarketplace,
    order_id: String(tx.order_id),
    sku_code: String(tx.sku_code),
    tx_date:
      tx.tx_date instanceof Date
        ? tx.tx_date.toISOString().slice(0, 10)
        : String(tx.tx_date).slice(0, 10),
    quantity: Math.max(1, toInt(tx.quantity)),
    gross_amount_idr: toInt(tx.gross_amount_idr),
    cogs_idr: toInt(tx.cogs_idr),
    cogs_estimated: Boolean(tx.cogs_estimated),
    admin_fee_idr: toInt(tx.admin_fee_idr),
    shipping_charged_idr: toInt(tx.shipping_charged_idr),
    net_payout_idr: toInt(tx.net_payout_idr),
    is_cod_return: Boolean(tx.is_cod_return),
    tracking_number: tx.tracking_number ? String(tx.tracking_number) : null,
    courier: tx.courier ? String(tx.courier) : null,
    origin_city: tx.origin_city ? String(tx.origin_city) : null,
    destination_city: tx.destination_city ? String(tx.destination_city) : null,
    billed_weight_gram:
      tx.billed_weight_gram !== null && tx.billed_weight_gram !== undefined
        ? toInt(tx.billed_weight_gram)
        : null,
    evidence_image_url: tx.evidence_image_url
      ? String(tx.evidence_image_url)
      : null,
  }));

  const skuPriceUpdates: SkuPriceUpdate[] = skuUpdatesRes.rows.map((s) => ({
    id: String(s.id),
    batch_id: String(s.batch_id),
    approval_id: String(s.approval_id),
    sku_code: String(s.sku_code),
    current_price_idr: toInt(s.current_price_idr),
    cogs_idr: toInt(s.cogs_idr),
    current_margin_bps: toInt(s.current_margin_bps),
    recommended_price_idr: toInt(s.recommended_price_idr),
    approved_price_idr: toInt(s.approved_price_idr),
    projected_margin_bps: toInt(s.projected_margin_bps),
    created_at:
      s.created_at instanceof Date
        ? s.created_at.toISOString()
        : String(s.created_at ?? new Date().toISOString()),
  }));

  const hitlApprovals: HitlApproval[] = hitlRes.rows.map((row) => ({
    id: String(row.id),
    batch_id: String(row.batch_id),
    thread_id: String(row.thread_id),
    gate_type: row.gate_type as GateType,
    ...reviewFields(row),
      idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    proposed_payload:
      row.proposed_payload && typeof row.proposed_payload === "object"
        ? (row.proposed_payload as Record<string, unknown>)
        : {},
    final_payload:
      row.final_payload && typeof row.final_payload === "object"
        ? (row.final_payload as Record<string, unknown>)
        : null,
    human_override_diff:
      row.human_override_diff && typeof row.human_override_diff === "object"
        ? (row.human_override_diff as Record<string, unknown>)
        : null,
    decision: row.decision as HitlDecision,
    reviewer_note: row.reviewer_note ? String(row.reviewer_note) : null,
    generated_artifact_url: row.generated_artifact_url
      ? String(row.generated_artifact_url)
      : null,
    resolved_at:
      row.resolved_at instanceof Date
        ? row.resolved_at.toISOString()
        : row.resolved_at
          ? String(row.resolved_at)
          : null,
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
  }));

  const findings: AuditFinding[] = findingsRes.rows.map((f) => ({
    id: String(f.id),
    batch_id: String(f.batch_id),
    transaction_id: f.transaction_id ? String(f.transaction_id) : null,
    finding_type: f.finding_type,
    expected_amount_idr: toInt(f.expected_amount_idr),
    actual_amount_idr: toInt(f.actual_amount_idr),
    discrepancy_idr: toInt(f.discrepancy_idr),
    regulation_ref: f.regulation_ref ? String(f.regulation_ref) : null,
    confidence_score: Number(f.confidence_score ?? 1),
    details:
      f.details && typeof f.details === "object"
        ? (f.details as Record<string, unknown>)
        : {},
    created_at:
      f.created_at instanceof Date
        ? f.created_at.toISOString()
        : String(f.created_at ?? new Date().toISOString()),
  }));

  const grossRevenue = toInt(batchRow.gross_revenue_idr);
  let deterministicSummary: DeterministicSummary | null = null;
  if (
    findings.length > 0 ||
    batchRow.status === "WAITING_HITL" ||
    batchRow.status === "COMPLETED"
  ) {
    let adminLeak = 0;
    let codLeak = 0;
    let shippingLeak = 0;
    const erodedSkus = new Set<string>();
    for (const f of findings) {
      if (f.finding_type === "ADMIN_DISCOUNT_MISSING")
        adminLeak += f.discrepancy_idr;
      else if (f.finding_type === "COD_RETURN_OVERCHARGE")
        codLeak += f.discrepancy_idr;
      else if (f.finding_type === "SHIPPING_DISCREPANCY")
        shippingLeak += f.discrepancy_idr;
      else if (f.finding_type === "MARGIN_EROSION") {
        erodedSkus.add(String(f.details?.sku_code ?? f.id));
      }
    }
    const taxRadar = evaluateTaxThresholdRadar(
      storeContext.ytd_prior_revenue_idr,
      grossRevenue
    );
    deterministicSummary = {
      total_orders: toInt(batchRow.total_orders),
      gross_revenue_idr: grossRevenue,
      total_leakage_idr: adminLeak + codLeak + shippingLeak,
      admin_discount_leakage_idr: adminLeak,
      cod_return_leakage_idr: codLeak,
      shipping_discrepancy_idr: shippingLeak,
      ytd_prior_revenue_idr: taxRadar.ytd_prior_revenue_idr,
      ytd_total_revenue_idr: taxRadar.ytd_total_revenue_idr,
      tax_status: taxRadar.tax_status,
      estimated_pph22_idr: taxRadar.estimated_pph22_idr,
      eroded_sku_count: erodedSkus.size,
    };
  }

  const batchMeta: WorkspaceBatchMeta = {
    id: String(batchRow.id),
    thread_id: String(batchRow.thread_id),
    preset_type: String(batchRow.preset_type) as PresetType,
    store_name: String(batchRow.store_name),
    marketplace: String(batchRow.marketplace),
    file_name: String(batchRow.file_name),
    merchantReport: Boolean(batchRow.store_id) && batchRow.preset_type === "custom",
    total_orders: toInt(batchRow.total_orders),
    gross_revenue_idr: grossRevenue,
    detected_leakage_idr: toInt(batchRow.detected_leakage_idr),
    status: String(batchRow.status) as BatchStatus,
    created_at:
      batchRow.created_at instanceof Date
        ? batchRow.created_at.toISOString()
        : String(batchRow.created_at ?? new Date().toISOString()),
  };

  return (
    <WorkspaceShell
      merchantRole={role}
      batch={batchMeta}
      storeContext={storeContext}
      transactions={transactions}
      findings={findings}
      deterministicSummary={deterministicSummary}
      hitlApprovals={hitlApprovals}
      skuPriceUpdates={skuPriceUpdates}
      rawIngest={rawIngest}
    />
  );
}
