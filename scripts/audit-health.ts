import { closePool, getPool } from "../src/lib/db/pool";

// Operator CLI only. Aggregate in PostgreSQL so no per-batch values reach stdout.
const summary = `
WITH recent AS MATERIALIZED (
  SELECT id, status, created_at, COALESCE(owner_hash LIKE 'jury:%', false) AS jury
  FROM settlement_batches
  WHERE created_at BETWEEN now() - interval '1 hour' AND now()
  ORDER BY created_at DESC, id DESC LIMIT 201
), sample AS (
  SELECT * FROM recent ORDER BY created_at DESC, id DESC LIMIT 200
)
SELECT
  (SELECT count(*) > 200 FROM recent) AS truncated,
  count(*)::int AS sampled,
  count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
  count(*) FILTER (WHERE status = 'FAILED')::int AS failed,
  count(*) FILTER (WHERE status = 'WAITING_HITL')::int AS waiting_hitl,
  count(*) FILTER (WHERE status = 'PROCESSING')::int AS processing,
  count(*) FILTER (WHERE status NOT IN ('COMPLETED','FAILED','WAITING_HITL','PROCESSING'))::int AS unknown_status,
  count(*) FILTER (WHERE retried)::int AS batches_with_verifier_retry,
  count(*) FILTER (WHERE verified_at IS NULL)::int AS no_verification,
  count(*) FILTER (WHERE verified_at IS NOT NULL AND jury)::int AS jury_verified,
  count(*) FILTER (WHERE NOT jury AND source = 'gemini_ai')::int AS gemini_verified,
  count(*) FILTER (WHERE NOT jury AND source = 'deterministic_fallback')::int AS fallback_verified,
  count(*) FILTER (WHERE NOT jury AND verified_at IS NOT NULL AND
    COALESCE(source,'') NOT IN ('gemini_ai','deterministic_fallback'))::int AS unknown_source,
  round(max(extract(epoch FROM verified_at - b.created_at) * 1000)
    FILTER (WHERE verified_at BETWEEN b.created_at AND now()))::int AS max_to_verification_ms
FROM sample b
CROSS JOIN LATERAL (
  SELECT bool_or(action_type = 'NEURO_SYMBOLIC_VERIFIER_RETRY') AS retried,
    min(created_at) FILTER (WHERE action_type = 'NEURO_SYMBOLIC_VERIFIED') AS verified_at,
    CASE WHEN count(*) FILTER (WHERE action_type = 'NEURO_SYMBOLIC_VERIFIED') = 1
      THEN max(payload->>'draft_source') FILTER (WHERE action_type = 'NEURO_SYMBOLIC_VERIFIED')
    END AS source
  FROM audit_logs
  WHERE batch_id = b.id AND actor = 'AGENT_NODE'
    AND action_type IN ('NEURO_SYMBOLIC_VERIFIED','NEURO_SYMBOLIC_VERIFIER_RETRY')
) events`;

async function main() {
  const target = URL.parse(process.env.DATABASE_URL ?? "");
  if (!target?.hostname || !["postgres:", "postgresql:"].includes(target.protocol) || target.pathname.length <= 1) {
    console.error("AUDIT_HEALTH_INVALID_TARGET");
    process.exitCode = 1;
    return;
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '3s'");
    const { rows } = await client.query(summary);
    await client.query("ROLLBACK");
    console.log(JSON.stringify(rows[0]));
  } finally {
    client.release(true);
  }
}

main().finally(closePool).catch(() => {
  // Connection, schema and timeout errors may include credentials or tenant data.
  console.error("AUDIT_HEALTH_UNAVAILABLE");
  process.exitCode = 1;
});
