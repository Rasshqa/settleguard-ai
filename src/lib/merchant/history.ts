import { z } from "zod";
import { getPool } from "@/lib/db/pool";
import { BatchStatusSchema, type BatchStatus } from "@/lib/domain/types";
import { storeActor, storeScope } from "@/lib/session";

const query = z.object({
  store: z.string().uuid(),
  status: BatchStatusSchema.optional(),
  before: z.string().uuid().optional(),
  batch: z.string().uuid().optional(),
}).strict();
const pageSize = 10;

type Entry = {
  id: string; created_at: Date; status: BatchStatus; marketplace: string;
  source: string; total_orders: number; gross_revenue_idr: string; detected_leakage_idr: string;
  rules: string | null; first_date: string | null; last_date: string | null; findings: number;
  reviews: { gate: string; version: number; decision: string }[] | null;
};

export async function history(hash: string | null, params: Record<string, unknown>) {
  const parsed = query.safeParse(params);
  if (!parsed.success) return null;
  const { store, status, before, batch } = parsed.data;
  if (batch && (before || status)) return null;
  const actor = await storeActor(hash, "read");
  if (!actor || actor.store_id !== store) return null;

  // The URL is only an assertion about the current selection. Never use demo scope.
  const { rows } = await getPool().query<Entry>(
    `SELECT b.id, b.created_at, b.status, b.marketplace, b.total_orders,
            b.gross_revenue_idr, b.detected_leakage_idr,
            CASE WHEN b.preset_type IN ('standard','schema_drift') THEN 'Contoh sintetis'
                 WHEN lower(right(b.file_name,5))='.xlsx' THEN 'XLSX'
                 WHEN lower(right(b.file_name,4))='.csv' THEN 'CSV'
                 ELSE 'Sumber lain' END AS source,
            (SELECT min(tx_date)::text FROM settlement_transactions WHERE batch_id=b.id) AS first_date,
            (SELECT max(tx_date)::text FROM settlement_transactions WHERE batch_id=b.id) AS last_date,
            (SELECT left(payload->>'rules', 64) FROM audit_logs WHERE batch_id=b.id
              AND actor='DETERMINISTIC_TOOL' AND action_type='DETERMINISTIC_AUDIT_COMPLETED'
              ORDER BY batch_seq DESC LIMIT 1) AS rules,
            (SELECT count(*)::int FROM audit_findings WHERE batch_id=b.id) AS findings,
            CASE WHEN $4::uuid IS NOT NULL THEN
              (SELECT json_agg(json_build_object('gate', gate_type, 'version', proposal_version,
                       'decision', decision) ORDER BY gate_type)
               FROM hitl_approvals WHERE batch_id=b.id AND thread_id=b.thread_id)
            END AS reviews
       FROM settlement_batches b
       WHERE b.store_id=$1 AND b.owner_hash=$2
         AND ($3::text IS NULL OR b.status=$3)
         AND ($4::uuid IS NULL OR b.id=$4)
         AND ($5::uuid IS NULL OR (b.created_at,b.id) <
              (SELECT c.created_at,c.id FROM settlement_batches c
               WHERE c.id=$5 AND c.store_id=$1 AND c.owner_hash=$2 AND ($3 IS NULL OR c.status=$3)))
       ORDER BY b.created_at DESC, b.id DESC LIMIT $6`,
    [actor.store_id, storeScope(actor.store_id), status, batch, before, batch ? 1 : pageSize + 1]
  );
  if (!rows.length && (batch || before)) return null;
  return { store, name: actor.name, status, batch, before, rows: rows.slice(0, pageSize),
    next: rows.length > pageSize ? rows[pageSize - 1].id : undefined };
}
