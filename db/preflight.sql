-- Freeze contract for the demo. Only return labels defined here, never application rows.
-- Resolve the same unqualified tables as the app. PostgresSaver targets public explicitly.
WITH required_tables(name) AS (VALUES
  ('schema_mappings'), ('settlement_batches'), ('settlement_transactions'),
  ('audit_findings'), ('hitl_approvals'), ('sku_price_updates'), ('audit_logs'),
  ('rate_limits'), ('upload_sessions'), ('public.checkpoint_migrations'),
  ('public.checkpoints'), ('public.checkpoint_blobs'), ('public.checkpoint_writes')
),
required_columns(rel, col, type_name, needs_default) AS (VALUES
  ('upload_sessions', 'owner_hash', 'text', false),
  ('upload_sessions', 'expires_at', 'timestamp with time zone', true),
  ('settlement_batches', 'owner_hash', 'text', false),
  ('settlement_batches', 'upload_key', 'character varying(128)', false),
  ('settlement_batches', 'upload_fingerprint', 'text', false),
  ('settlement_batches', 'upload_total_orders', 'integer', false),
  ('settlement_batches', 'audit_count', 'integer', true),
  ('settlement_batches', 'audit_head', 'text', true),
  ('hitl_approvals', 'proposal_version', 'integer', true),
  ('hitl_approvals', 'decision_hash', 'text', false)
),
required_indexes(rel, idx, is_unique, keys, predicate) AS (VALUES
  ('upload_sessions', 'upload_sessions_pkey', true, ARRAY['owner_hash'], NULL),
  ('upload_sessions', 'upload_sessions_expiry_idx', false, ARRAY['expires_at'], NULL),
  ('settlement_batches', 'settlement_batches_owner_hash_idx', false, ARRAY['owner_hash'], 'owner_hash IS NOT NULL'),
  ('settlement_batches', 'settlement_batches_owner_upload_key_idx', true,
    ARRAY['owner_hash','upload_key'], 'upload_key IS NOT NULL'),
  ('hitl_approvals', 'idx_one_active_gate', true, ARRAY['batch_id'], $$decision::text = 'ACTIVE_PENDING'::text$$),
  ('sku_price_updates', 'idx_price_approval_sku', true, ARRAY['approval_id','sku_code'], NULL)
)
SELECT 'table ' || name AS problem FROM required_tables
WHERE NOT EXISTS (
  SELECT FROM pg_class WHERE oid = to_regclass(name) AND relkind IN ('r','p')
)
UNION ALL
SELECT 'column ' || rel || '.' || col FROM required_columns
WHERE NOT EXISTS (
  SELECT FROM pg_attribute
  WHERE attrelid = to_regclass(rel) AND attname = col AND NOT attisdropped
    AND format_type(atttypid, atttypmod) = type_name
    AND (NOT needs_default OR atthasdef)
)
UNION ALL
SELECT 'index ' || idx FROM required_indexes
WHERE NOT EXISTS (
  SELECT FROM pg_index i
  WHERE i.indrelid = to_regclass(rel) AND i.indexrelid = to_regclass(idx)
    AND i.indisunique = is_unique AND i.indisvalid AND i.indisready AND i.indimmediate
    AND ARRAY(SELECT pg_get_indexdef(i.indexrelid, n, true)
              FROM generate_series(1, i.indnkeyatts) n) = keys
    AND pg_get_expr(i.indpred, i.indrelid, true) IS NOT DISTINCT FROM predicate
)
UNION ALL
SELECT 'trigger hitl_approvals.guard_hitl_transition' WHERE NOT EXISTS (
  SELECT FROM pg_trigger
  WHERE tgrelid = to_regclass('hitl_approvals') AND tgname = 'guard_hitl_transition'
    AND tgfoid = to_regprocedure('guard_hitl_transition()')
    AND tgenabled IN ('O','A') AND tgtype = 19 -- row-level BEFORE UPDATE
)
ORDER BY problem;
