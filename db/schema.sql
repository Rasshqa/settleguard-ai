-- SettleGuard AI — Neon PostgreSQL Schema
-- All monetary values use BIGINT (whole Rupiah, zero floating-point drift).
-- All percentages use INT basis points (e.g., 15% = 1500 bps).

-- 1. Adaptive Schema-Drift Normalizer Cache
CREATE TABLE IF NOT EXISTS schema_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketplace VARCHAR(32) NOT NULL, -- 'shopee' | 'tiktok_shop' | 'mixed'
    header_hash VARCHAR(64) UNIQUE NOT NULL,
    raw_headers JSONB NOT NULL,
    canonical_mapping JSONB NOT NULL,
    created_by VARCHAR(32) NOT NULL DEFAULT 'ai_agent', -- 'ai_agent' | 'system_seed'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Settlement Audit Batches (Full isolation per visitor / demo batch)
CREATE TABLE IF NOT EXISTS settlement_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id VARCHAR(128) UNIQUE NOT NULL,
    preset_type VARCHAR(32) NOT NULL DEFAULT 'custom', -- 'custom' | 'standard' | 'schema_drift'
    store_name VARCHAR(128) NOT NULL,
    marketplace VARCHAR(32) NOT NULL, -- 'shopee' | 'tiktok_shop' | 'mixed'
    file_name VARCHAR(255) NOT NULL,
    store_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    total_orders INT NOT NULL DEFAULT 0,
    gross_revenue_idr BIGINT NOT NULL DEFAULT 0,
    detected_leakage_idr BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'PROCESSING', -- 'PROCESSING' | 'WAITING_HITL' | 'COMPLETED' | 'FAILED'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Normalized Settlement Transactions (with logistics & COGS)
CREATE TABLE IF NOT EXISTS settlement_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    marketplace VARCHAR(32) NOT NULL, -- 'shopee' | 'tiktok_shop'
    order_id VARCHAR(128) NOT NULL,
    sku_code VARCHAR(64) NOT NULL,
    tx_date DATE NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    gross_amount_idr BIGINT NOT NULL,
    cogs_idr BIGINT NOT NULL DEFAULT 0,
    cogs_estimated BOOLEAN NOT NULL DEFAULT FALSE,
    admin_fee_idr BIGINT NOT NULL,
    shipping_charged_idr BIGINT NOT NULL,
    net_payout_idr BIGINT NOT NULL,
    is_cod_return BOOLEAN NOT NULL DEFAULT FALSE,
    tracking_number VARCHAR(128),
    courier VARCHAR(64),
    origin_city VARCHAR(128),
    destination_city VARCHAR(128),
    billed_weight_gram INT,
    evidence_image_url TEXT
);

-- 4. Audit Findings (Deterministic & Multimodal results)
CREATE TABLE IF NOT EXISTS audit_findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES settlement_transactions(id) ON DELETE SET NULL,
    finding_type VARCHAR(64) NOT NULL, -- 'ADMIN_DISCOUNT_MISSING' | 'COD_RETURN_OVERCHARGE' | 'SHIPPING_DISCREPANCY' | 'MARGIN_EROSION'
    expected_amount_idr BIGINT NOT NULL,
    actual_amount_idr BIGINT NOT NULL,
    discrepancy_idr BIGINT NOT NULL,
    regulation_ref VARCHAR(128),
    confidence_score NUMERIC(4,2) NOT NULL DEFAULT 1.00,
    details JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Human-in-the-Loop (HITL) Approval Gates
CREATE TABLE IF NOT EXISTS hitl_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    thread_id VARCHAR(128) NOT NULL,
    gate_type VARCHAR(64) NOT NULL, -- 'GATE_1_DISPUTE' | 'GATE_2_TAX_PMK37' | 'GATE_3_SKU_PRICING'
    idempotency_key VARCHAR(128) UNIQUE,
    proposed_payload JSONB NOT NULL,
    final_payload JSONB,
    human_override_diff JSONB,
    decision VARCHAR(32) NOT NULL DEFAULT 'QUEUED_PENDING', -- 'ACTIVE_PENDING' | 'QUEUED_PENDING' | 'APPROVED' | 'EDITED' | 'REJECTED'
    reviewer_note TEXT,
    generated_artifact_url TEXT,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (batch_id, gate_type)
);

-- 6. SKU Price Updates (Gate 3 outputs — isolated per batch_id)
CREATE TABLE IF NOT EXISTS sku_price_updates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    approval_id UUID NOT NULL REFERENCES hitl_approvals(id) ON DELETE CASCADE,
    sku_code VARCHAR(64) NOT NULL,
    current_price_idr BIGINT NOT NULL,
    cogs_idr BIGINT NOT NULL,
    current_margin_bps INT NOT NULL,
    recommended_price_idr BIGINT NOT NULL,
    approved_price_idr BIGINT NOT NULL,
    projected_margin_bps INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Tamper-Evident Per-Batch Hash-Chained Audit Trail
CREATE TABLE IF NOT EXISTS audit_logs (
    seq_id BIGSERIAL PRIMARY KEY,
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    batch_seq INT NOT NULL,
    actor VARCHAR(64) NOT NULL, -- 'AGENT_NODE' | 'DETERMINISTIC_TOOL' | 'HUMAN_USER'
    action_type VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    prev_hash VARCHAR(64) NOT NULL, -- 'GENESIS' for batch_seq = 1
    curr_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (batch_id, batch_seq)
);

-- 8. Neon-Backed IP Rate Limits (No Redis / CAPTCHA)
CREATE TABLE IF NOT EXISTS rate_limits (
    ip_hash VARCHAR(64) NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INT NOT NULL DEFAULT 1,
    PRIMARY KEY (ip_hash, window_start)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_tx_batch ON settlement_transactions(batch_id);
CREATE INDEX IF NOT EXISTS idx_tx_tracking ON settlement_transactions(tracking_number);
CREATE INDEX IF NOT EXISTS idx_findings_batch ON audit_findings(batch_id);
CREATE INDEX IF NOT EXISTS idx_hitl_thread ON hitl_approvals(thread_id);
CREATE INDEX IF NOT EXISTS idx_sku_updates_batch ON sku_price_updates(batch_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_batch_seq ON audit_logs(batch_id, batch_seq);

-- Idempotent system seed for canonical Shopee/TikTok Shop schema headers
INSERT INTO schema_mappings (marketplace, header_hash, raw_headers, canonical_mapping, created_by)
VALUES (
    'mixed',
    'be9337fd3636a5a6faa8c0680afc7cd41f5c60090313b7731bcef90657603cc9',
    '["marketplace","order_id","sku_code","tx_date","quantity","gross_amount_idr","cogs_idr","admin_fee_idr","shipping_charged_idr","net_payout_idr","is_cod_return","tracking_number","courier","origin_city","destination_city","billed_weight_gram"]'::jsonb,
    '{"marketplace":"marketplace","order_id":"order_id","sku_code":"sku_code","tx_date":"tx_date","quantity":"quantity","gross_amount_idr":"gross_amount_idr","cogs_idr":"cogs_idr","admin_fee_idr":"admin_fee_idr","shipping_charged_idr":"shipping_charged_idr","net_payout_idr":"net_payout_idr","is_cod_return":"is_cod_return","tracking_number":"tracking_number","courier":"courier","origin_city":"origin_city","destination_city":"destination_city","billed_weight_gram":"billed_weight_gram"}'::jsonb,
    'system_seed'
)
ON CONFLICT (header_hash) DO NOTHING;

-- Existing unowned batches stay inaccessible to browser sessions.
ALTER TABLE settlement_batches ADD COLUMN IF NOT EXISTS owner_hash text;
CREATE INDEX IF NOT EXISTS settlement_batches_owner_hash_idx
  ON settlement_batches (owner_hash) WHERE owner_hash IS NOT NULL;
