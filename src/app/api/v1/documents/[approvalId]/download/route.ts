import { digest } from "@/lib/hitl/proposal";
import { requestScope } from "@/lib/session";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import {
  generateDisputePackPdf,
  generateTaxDeclarationPdf,
} from "@/lib/documents/pdf-generator";
import { generateSkuPriceUpdatesCsv } from "@/lib/documents/csv-exporter";
import {
  stripIngestContext,
  type AuditFinding,
  type GateType,
  type HitlApproval,
  type HitlDecision,
  type SkuPriceUpdate,
} from "@/lib/domain/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toInt(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? new Date().toISOString());
}

function toNullableIsoString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return toIsoString(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ approvalId: string }> }
) {
  const { approvalId } = await context.params;

  if (!UUID_REGEX.test(approvalId)) {
    return NextResponse.json(
      { error: "approvalId bukan UUID yang valid." },
      { status: 400 }
    );
  }

  try {
    const pool = getPool();
    const res = await pool.query(
      `SELECT a.id, a.batch_id, a.thread_id, a.gate_type, a.idempotency_key, a.decision_hash,
              (SELECT payload->>'execution_hash' FROM audit_logs
               WHERE batch_id=a.batch_id AND actor='HUMAN_USER' AND payload->>'approval_id'=a.id::text
               ORDER BY batch_seq DESC LIMIT 1) AS execution_hash,
              a.proposed_payload, a.final_payload, a.human_override_diff,
              a.decision, a.reviewer_note, a.generated_artifact_url,
              a.resolved_at, a.created_at,
              b.store_name, b.marketplace, b.file_name, b.store_context,
              b.total_orders, b.gross_revenue_idr, b.detected_leakage_idr
       FROM hitl_approvals a
       INNER JOIN settlement_batches b ON b.id = a.batch_id
       WHERE a.id = $1 AND b.owner_hash = $2
       LIMIT 1`,
      [approvalId, await requestScope(_request)]
    );

    if ((res.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { error: "Dokumen approval tidak ditemukan." },
        { status: 404 }
      );
    }

    const row = res.rows[0] as Record<string, unknown>;
    const decision = String(row.decision) as HitlDecision;

    if (
      !["APPROVED", "EDITED"].includes(decision) || !row.decision_hash ||
      !isObject(row.final_payload) || row.execution_hash !== digest(row.final_payload)
    ) {
      return NextResponse.json(
        {
          error:
            decision === "REJECTED"
              ? "Gate ini ditolak sehingga dokumen tidak dihasilkan."
              : "Dokumen belum tersedia karena gate belum disetujui.",
        },
        { status: 409 }
      );
    }

    const gateType = String(row.gate_type) as GateType;
    const shortId = String(row.id).slice(0, 8);

    if (gateType === "GATE_3_SKU_PRICING") {
      const skuRes = await pool.query(
        `SELECT id, batch_id, approval_id, sku_code, current_price_idr,
                cogs_idr, current_margin_bps, recommended_price_idr,
                approved_price_idr, projected_margin_bps, created_at
         FROM sku_price_updates
         WHERE batch_id = $1 AND approval_id = $2
         ORDER BY sku_code ASC`,
        [String(row.batch_id), String(row.id)]
      );

      const skuRows: SkuPriceUpdate[] = skuRes.rows.map((s) => ({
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
        created_at: toIsoString(s.created_at),
      }));

      const approved = row.final_payload.approved_sku_updates;
      const bySku = new Map(skuRows.map(item => [item.sku_code, item]));
      if (!Array.isArray(approved) || approved.length !== skuRows.length ||
          approved.some(item => !isObject(item) || !Object.entries(item).every(([key, value]) =>
            bySku.get(String(item.sku_code))?.[key as keyof SkuPriceUpdate] === value))) {
        return NextResponse.json({ error: "Harga tidak sesuai persetujuan." }, { status: 409 });
      }
      const csvBody = generateSkuPriceUpdatesCsv(skuRows);
      const filename = `settleguard-sku-prices-${shortId}.csv`;

      return new Response(csvBody, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const approval: HitlApproval = {
      id: String(row.id),
      batch_id: String(row.batch_id),
      thread_id: String(row.thread_id),
      gate_type: gateType,
      idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
      proposed_payload: isObject(row.proposed_payload)
        ? row.proposed_payload
        : {},
      final_payload: isObject(row.final_payload) ? row.final_payload : null,
      human_override_diff: isObject(row.human_override_diff)
        ? row.human_override_diff
        : null,
      decision,
      reviewer_note: row.reviewer_note ? String(row.reviewer_note) : null,
      generated_artifact_url: row.generated_artifact_url
        ? String(row.generated_artifact_url)
        : null,
      resolved_at: toNullableIsoString(row.resolved_at),
      created_at: toIsoString(row.created_at),
    };

    const storeContext = stripIngestContext({
      ...stripIngestContext(row.store_context),
      ...(isObject(row.final_payload.store_profile) ? row.final_payload.store_profile : {}),
    });
    const batchMeta = {
      id: String(row.batch_id),
      thread_id: String(row.thread_id),
      store_name: String(row.store_name),
      marketplace: String(row.marketplace),
      file_name: String(row.file_name),
      total_orders: toInt(row.total_orders),
      gross_revenue_idr: toInt(row.gross_revenue_idr),
      detected_leakage_idr: toInt(row.detected_leakage_idr),
    };

    let pdfBytes: Uint8Array;
    let filename: string;

    if (gateType === "GATE_1_DISPUTE") {
      const findingsRes = await pool.query(
        `SELECT id, batch_id, transaction_id, finding_type,
                expected_amount_idr, actual_amount_idr, discrepancy_idr,
                regulation_ref, confidence_score, details, created_at
         FROM audit_findings
         WHERE batch_id = $1
         ORDER BY created_at ASC, id ASC`,
        [approval.batch_id]
      );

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
        details: isObject(f.details) ? f.details : {},
        created_at: toIsoString(f.created_at),
      }));

      pdfBytes = await generateDisputePackPdf({
        batch: batchMeta,
        storeContext,
        approval,
        findings,
      });
      filename = `settleguard-dispute-${shortId}.pdf`;
    } else {
      pdfBytes = await generateTaxDeclarationPdf({
        batch: batchMeta,
        storeContext,
        approval,
      });
      filename = `settleguard-tax-declaration-${shortId}.pdf`;
    }

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    console.error("[API] Document download error:");
    return NextResponse.json(
      { error: "Gagal membuat dokumen PDF." },
      { status: 500 }
    );
  }
}
