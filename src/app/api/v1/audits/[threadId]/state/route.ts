import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import {
  stripIngestContext,
  type AuditFinding,
  type DeterministicSummary,
  type HitlApproval,
  type SettlementBatch,
  type SettlementTransaction,
  type SkuPriceUpdate,
  type TaxStatus,
} from "@/lib/domain/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PMK37_THRESHOLD_IDR = 500_000_000;
const PMK37_APPROACHING_IDR = 400_000_000;
const PPH22_BPS = 50; // 0.5% = 50 bps

function toInt(value: unknown, fallback: number = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function toIsoDateString(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value ?? "").slice(0, 10);
}

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value ?? new Date().toISOString());
}

function computeTaxRadar(
  ytdPriorRevenueIdr: number,
  batchGrossRevenueIdr: number
): {
  ytd_total_revenue_idr: number;
  tax_status: TaxStatus;
  estimated_pph22_idr: number;
} {
  const ytd_total_revenue_idr = ytdPriorRevenueIdr + batchGrossRevenueIdr;
  let tax_status: TaxStatus = "SAFE";
  let estimated_pph22_idr = 0;

  if (ytd_total_revenue_idr > PMK37_THRESHOLD_IDR) {
    tax_status = "EXCEEDED_THRESHOLD";
    const excess = ytd_total_revenue_idr - PMK37_THRESHOLD_IDR;
    estimated_pph22_idr = Math.floor((excess * PPH22_BPS) / 10000);
  } else if (ytd_total_revenue_idr >= PMK37_APPROACHING_IDR) {
    tax_status = "APPROACHING_THRESHOLD";
  }

  return { ytd_total_revenue_idr, tax_status, estimated_pph22_idr };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  try {
    const { threadId } = await context.params;
    if (!threadId || !threadId.trim()) {
      return NextResponse.json(
        { error: "Parameter threadId wajib diisi." },
        { status: 400 }
      );
    }

    const pool = getPool();

    const batchRes = await pool.query(
      `SELECT id, thread_id, preset_type, store_name, marketplace, file_name,
              store_context, total_orders, gross_revenue_idr, detected_leakage_idr,
              status, created_at
       FROM settlement_batches
       WHERE thread_id = $1
       LIMIT 1`,
      [threadId]
    );

    if (batchRes.rowCount === 0) {
      return NextResponse.json(
        { error: "Settlement Batch tidak ditemukan." },
        { status: 404 }
      );
    }

    const row = batchRes.rows[0];
    const storeContext = stripIngestContext(row.store_context);

    const batch: SettlementBatch = {
      id: String(row.id),
      thread_id: String(row.thread_id),
      preset_type: row.preset_type,
      store_name: String(row.store_name),
      marketplace: row.marketplace,
      file_name: String(row.file_name),
      store_context: storeContext,
      total_orders: toInt(row.total_orders),
      gross_revenue_idr: toInt(row.gross_revenue_idr),
      detected_leakage_idr: toInt(row.detected_leakage_idr),
      status: row.status,
      created_at: toIsoTimestamp(row.created_at),
    };

    const [txRes, findingsRes, hitlRes, skuRes, logRes] = await Promise.all([
      pool.query(
        `SELECT id, batch_id, marketplace, order_id, sku_code, tx_date, quantity,
                gross_amount_idr, cogs_idr, cogs_estimated, admin_fee_idr,
                shipping_charged_idr, net_payout_idr, is_cod_return,
                tracking_number, courier, origin_city, destination_city,
                billed_weight_gram, evidence_image_url
         FROM settlement_transactions
         WHERE batch_id = $1
         ORDER BY tx_date ASC, order_id ASC`,
        [batch.id]
      ),
      pool.query(
        `SELECT id, batch_id, transaction_id, finding_type,
                expected_amount_idr, actual_amount_idr, discrepancy_idr,
                regulation_ref, confidence_score, details, created_at
         FROM audit_findings
         WHERE batch_id = $1
         ORDER BY created_at ASC, id ASC`,
        [batch.id]
      ),
      pool.query(
        `SELECT id, batch_id, thread_id, gate_type, idempotency_key,
                proposed_payload, final_payload, human_override_diff,
                decision, reviewer_note, generated_artifact_url,
                resolved_at, created_at
         FROM hitl_approvals
         WHERE batch_id = $1
         ORDER BY CASE gate_type
           WHEN 'GATE_1_DISPUTE' THEN 1
           WHEN 'GATE_2_TAX_PMK37' THEN 2
           WHEN 'GATE_3_SKU_PRICING' THEN 3
           ELSE 4
         END`,
        [batch.id]
      ),
      pool.query(
        `SELECT id, batch_id, approval_id, sku_code, current_price_idr,
                cogs_idr, current_margin_bps, recommended_price_idr,
                approved_price_idr, projected_margin_bps, created_at
         FROM sku_price_updates
         WHERE batch_id = $1
         ORDER BY sku_code ASC`,
        [batch.id]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS entry_count,
                COALESCE(MAX(batch_seq), 0)::int AS latest_seq,
                (SELECT curr_hash FROM audit_logs WHERE batch_id = $1 ORDER BY batch_seq DESC LIMIT 1) AS latest_hash
         FROM audit_logs
         WHERE batch_id = $1`,
        [batch.id]
      ),
    ]);

    const transactions: SettlementTransaction[] = txRes.rows.map((tx) => ({
      id: String(tx.id),
      batch_id: String(tx.batch_id),
      marketplace: tx.marketplace,
      order_id: String(tx.order_id),
      sku_code: String(tx.sku_code),
      tx_date: toIsoDateString(tx.tx_date),
      quantity: toInt(tx.quantity, 1),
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
        tx.billed_weight_gram === null || tx.billed_weight_gram === undefined
          ? null
          : toInt(tx.billed_weight_gram),
      evidence_image_url: tx.evidence_image_url
        ? String(tx.evidence_image_url)
        : null,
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
      created_at: toIsoTimestamp(f.created_at),
    }));

    const hitl_approvals: HitlApproval[] = hitlRes.rows.map((h) => ({
      id: String(h.id),
      batch_id: String(h.batch_id),
      thread_id: String(h.thread_id),
      gate_type: h.gate_type,
      idempotency_key: h.idempotency_key ? String(h.idempotency_key) : null,
      proposed_payload:
        h.proposed_payload && typeof h.proposed_payload === "object"
          ? (h.proposed_payload as Record<string, unknown>)
          : {},
      final_payload:
        h.final_payload && typeof h.final_payload === "object"
          ? (h.final_payload as Record<string, unknown>)
          : null,
      human_override_diff:
        h.human_override_diff && typeof h.human_override_diff === "object"
          ? (h.human_override_diff as Record<string, unknown>)
          : null,
      decision: h.decision,
      reviewer_note: h.reviewer_note ? String(h.reviewer_note) : null,
      generated_artifact_url: h.generated_artifact_url
        ? String(h.generated_artifact_url)
        : null,
      resolved_at: h.resolved_at ? toIsoTimestamp(h.resolved_at) : null,
      created_at: toIsoTimestamp(h.created_at),
    }));

    const sku_price_updates: SkuPriceUpdate[] = skuRes.rows.map((s) => ({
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
      created_at: toIsoTimestamp(s.created_at),
    }));

    const logRow = logRes.rows[0];
    const audit_chain_summary = {
      entry_count: toInt(logRow?.entry_count),
      latest_seq: toInt(logRow?.latest_seq),
      latest_hash: logRow?.latest_hash ? String(logRow.latest_hash) : null,
    };

    let deterministic_summary: DeterministicSummary | null = null;
    if (findings.length > 0 || batch.status === "WAITING_HITL" || batch.status === "COMPLETED") {
      let admin_discount_leakage_idr = 0;
      let cod_return_leakage_idr = 0;
      let shipping_discrepancy_idr = 0;
      const erodedSkus = new Set<string>();

      for (const f of findings) {
        if (f.finding_type === "ADMIN_DISCOUNT_MISSING") {
          admin_discount_leakage_idr += f.discrepancy_idr;
        } else if (f.finding_type === "COD_RETURN_OVERCHARGE") {
          cod_return_leakage_idr += f.discrepancy_idr;
        } else if (f.finding_type === "SHIPPING_DISCREPANCY") {
          shipping_discrepancy_idr += f.discrepancy_idr;
        } else if (f.finding_type === "MARGIN_EROSION") {
          const skuCode = String(f.details?.sku_code ?? f.id);
          erodedSkus.add(skuCode);
        }
      }

      const taxRadar = computeTaxRadar(
        storeContext.ytd_prior_revenue_idr,
        batch.gross_revenue_idr
      );

      deterministic_summary = {
        total_orders: batch.total_orders,
        gross_revenue_idr: batch.gross_revenue_idr,
        total_leakage_idr:
          admin_discount_leakage_idr +
          cod_return_leakage_idr +
          shipping_discrepancy_idr,
        admin_discount_leakage_idr,
        cod_return_leakage_idr,
        shipping_discrepancy_idr,
        ytd_prior_revenue_idr: storeContext.ytd_prior_revenue_idr,
        ytd_total_revenue_idr: taxRadar.ytd_total_revenue_idr,
        tax_status: taxRadar.tax_status,
        estimated_pph22_idr: taxRadar.estimated_pph22_idr,
        eroded_sku_count: erodedSkus.size,
      };
    }

    return NextResponse.json({
      batch,
      store_context: storeContext,
      transactions,
      findings,
      deterministic_summary,
      hitl_approvals,
      sku_price_updates,
      audit_chain_summary,
    });
  } catch (error) {
    console.error("[GET /api/v1/audits/[threadId]/state] Unexpected error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memuat state batch." },
      { status: 500 }
    );
  }
}
