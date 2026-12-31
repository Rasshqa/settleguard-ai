import { appendAuditChainLog } from "./hash-chain";
import { getPool } from "@/lib/db/pool";
import type { AuditFinding, DeterministicSummary } from "@/lib/domain/types";
import type { AuditFindingInput } from "@/lib/rules/audit-rules";

function toInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? new Date().toISOString());
}

/**
 * Atomically persists deterministic Audit Findings and updates batch summary
 * totals in Neon PostgreSQL. Safe to re-run for the same batch_id.
 */
export async function persistAuditResults(
  batchId: string,
  findings: AuditFindingInput[],
  summary: DeterministicSummary
): Promise<AuditFinding[]> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const locked = await client.query(
      "SELECT id FROM settlement_batches WHERE id=$1 AND status='PROCESSING' FOR UPDATE", [batchId]);
    if (!locked.rowCount) throw new Error("Batch no longer processing");
    await client.query(`DELETE FROM audit_findings WHERE batch_id = $1`, [
      batchId,
    ]);

    const persisted: AuditFinding[] = [];
    for (const f of findings) {
      const res = await client.query(
        `INSERT INTO audit_findings (
           batch_id, transaction_id, finding_type,
           expected_amount_idr, actual_amount_idr, discrepancy_idr,
           regulation_ref, confidence_score, details
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         RETURNING id, batch_id, transaction_id, finding_type,
                   expected_amount_idr, actual_amount_idr, discrepancy_idr,
                   regulation_ref, confidence_score, details, created_at`,
        [
          batchId,
          f.transaction_id,
          f.finding_type,
          Math.trunc(f.expected_amount_idr),
          Math.trunc(f.actual_amount_idr),
          Math.trunc(f.discrepancy_idr),
          f.regulation_ref,
          f.confidence_score,
          JSON.stringify(f.details),
        ]
      );

      const row = res.rows[0];
      persisted.push({
        id: String(row.id),
        batch_id: String(row.batch_id),
        transaction_id: row.transaction_id ? String(row.transaction_id) : null,
        finding_type: row.finding_type,
        expected_amount_idr: toInt(row.expected_amount_idr),
        actual_amount_idr: toInt(row.actual_amount_idr),
        discrepancy_idr: toInt(row.discrepancy_idr),
        regulation_ref: row.regulation_ref ? String(row.regulation_ref) : null,
        confidence_score: Number(row.confidence_score ?? 1),
        details:
          row.details && typeof row.details === "object"
            ? (row.details as Record<string, unknown>)
            : {},
        created_at: toIsoTimestamp(row.created_at),
      });
    }

    await client.query(
      `UPDATE settlement_batches
       SET total_orders = $2,
           gross_revenue_idr = $3,
           detected_leakage_idr = $4
       WHERE id = $1`,
      [
        batchId,
        Math.trunc(summary.total_orders),
        Math.trunc(summary.gross_revenue_idr),
        Math.trunc(summary.total_leakage_idr),
      ]
    );

    await appendAuditChainLog(batchId, "DETERMINISTIC_TOOL", "DETERMINISTIC_AUDIT_COMPLETED",
      { ...summary, finding_count: persisted.length, rules: "sg-idr-v1" }, client);
    await client.query("COMMIT");
    return persisted;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
