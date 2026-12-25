# DATABASE SCHEMA — NEON POSTGRESQL

Semua nominal uang disimpan dalam tipe `BIGINT` (satuan Rupiah utuh, tanpa *floating-point error*) dan persentase dalam *basis points* (`INT`, mis. `15% = 1500 bps`) untuk mendukung **Neuro-Symbolic Verification**.

Skema ini dijalankan satu kali melalui script migrasi (`npm run db:migrate`) bersama inisialisasi tabel checkpointer LangGraph (`PostgresSaver.setup()`), bukan pada setiap *cold start* route handler.

```sql
-- 1. Adaptive Schema-Drift Normalizer Cache
-- Menyimpan pemetaan kolom CSV/Excel berdasarkan SHA-256 hash dari header file
CREATE TABLE IF NOT EXISTS schema_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    marketplace VARCHAR(32) NOT NULL, -- 'shopee' | 'tiktok_shop' | 'mixed'
    header_hash VARCHAR(64) UNIQUE NOT NULL,
    raw_headers JSONB NOT NULL,
    canonical_mapping JSONB NOT NULL, -- e.g. {"order_id": "No. Pesanan", "net_payout_idr": "Total Penghasilan"}
    created_by VARCHAR(32) NOT NULL DEFAULT 'ai_agent', -- 'ai_agent' | 'system_seed'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Settlement Audit Batches (Isolasi penuh per pengunjung / sesi demo)
CREATE TABLE IF NOT EXISTS settlement_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id VARCHAR(128) UNIQUE NOT NULL, -- Sinkron dengan LangGraph thread_id
    preset_type VARCHAR(32) NOT NULL DEFAULT 'custom', -- 'custom' | 'standard' | 'schema_drift'
    store_name VARCHAR(128) NOT NULL,
    marketplace VARCHAR(32) NOT NULL, -- 'shopee' | 'tiktok_shop' | 'mixed'
    file_name VARCHAR(255) NOT NULL,
    -- Profil fiktif toko untuk PMK 37/2025 & Gate 3:
    -- { ytd_prior_revenue_idr, fictional_npwp, owner_name, address, target_margin_bps, default_cogs_bps }
    store_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    total_orders INT NOT NULL DEFAULT 0,
    gross_revenue_idr BIGINT NOT NULL DEFAULT 0,
    detected_leakage_idr BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'PROCESSING', -- 'PROCESSING' | 'WAITING_HITL' | 'COMPLETED' | 'FAILED'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Normalized Settlement Transactions (Lengkap dengan logistik & HPP/COGS)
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
    evidence_image_url TEXT -- URL publik sintetis / data URI terkompresi
);

-- 4. Audit Findings (Hasil Deteksi Deterministik & Multimodal)
CREATE TABLE IF NOT EXISTS audit_findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES settlement_transactions(id) ON DELETE SET NULL,
    finding_type VARCHAR(64) NOT NULL, -- 'ADMIN_DISCOUNT_MISSING' | 'COD_RETURN_OVERCHARGE' | 'SHIPPING_DISCREPANCY' | 'MARGIN_EROSION'
    expected_amount_idr BIGINT NOT NULL,
    actual_amount_idr BIGINT NOT NULL,
    discrepancy_idr BIGINT NOT NULL,
    regulation_ref VARCHAR(128), -- e.g. 'Permen UMKM No. 3/2026' | 'PMK 37/2025'
    confidence_score NUMERIC(4,2) NOT NULL DEFAULT 1.00,
    details JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Human-in-the-Loop (HITL) Approval Gates (Idempotent & Pre-populated)
CREATE TABLE IF NOT EXISTS hitl_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    thread_id VARCHAR(128) NOT NULL,
    gate_type VARCHAR(64) NOT NULL, -- 'GATE_1_DISPUTE' | 'GATE_2_TAX_PMK37' | 'GATE_3_SKU_PRICING'
    idempotency_key VARCHAR(128) UNIQUE, -- Mencegah double-execution saat klik ganda/retry
    proposed_payload JSONB NOT NULL, -- Draf yang sudah lolos 2-layer Neuro-Symbolic Verifier
    final_payload JSONB, -- Diisi setelah user Approve/Edit
    human_override_diff JSONB, -- Selisih field sebelum vs sesudah bila decision = 'EDITED'
    decision VARCHAR(32) NOT NULL DEFAULT 'QUEUED_PENDING', -- 'ACTIVE_PENDING' | 'QUEUED_PENDING' | 'APPROVED' | 'EDITED' | 'REJECTED'
    reviewer_note TEXT,
    generated_artifact_url TEXT, -- Endpoint unduhan on-the-fly (/api/v1/documents/{approval_id}/download)
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (batch_id, gate_type)
);

-- 6. SKU Price Updates (Hasil Eksekusi Gate 3 — Terisolasi per batch_id)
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
-- Diserialisasi per batch_id dengan SELECT id FROM settlement_batches WHERE id = $1 FOR UPDATE
CREATE TABLE IF NOT EXISTS audit_logs (
    seq_id BIGSERIAL PRIMARY KEY,
    batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
    batch_seq INT NOT NULL, -- 1, 2, 3, ... berurutan dalam satu batch
    actor VARCHAR(64) NOT NULL, -- 'AGENT_NODE' | 'DETERMINISTIC_TOOL' | 'HUMAN_USER'
    action_type VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    prev_hash VARCHAR(64) NOT NULL, -- 'GENESIS' untuk batch_seq = 1
    curr_hash VARCHAR(64) NOT NULL, -- SHA256(prev_hash + '|' + batch_seq + '|' + actor + '|' + action_type + '|' + canonical_json(payload))
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (batch_id, batch_seq)
);

-- 8. Neon-Backed IP Rate Limits (Tanpa Redis/CAPTCHA)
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
```

## Catatan Operasional
* **Checkpointer LangGraph:** `@langchain/langgraph-checkpoint-postgres` membuat tabel checkpoint-nya sendiri (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`, `checkpoint_migrations`) saat `PostgresSaver.setup()` dipanggil sekali pada script migrasi (`npm run db:migrate`).
* **Anti-Race Condition Hash Chain:** Penulisan ke `audit_logs` wajib berada di dalam transaksi PostgreSQL yang mengunci baris induk batch (`SELECT id FROM settlement_batches WHERE id = $1 FOR UPDATE`), menghitung `batch_seq = COALESCE(MAX(batch_seq), 0) + 1`, mengambil `prev_hash` (`'GENESIS'` jika belum ada baris), lalu memasukkan baris baru secara atomik.
* **Artefak PDF & CSV On-The-Fly:** Tidak ada binary PDF/CSV yang disimpan di disk container maupun object storage. Endpoint `GET /api/v1/documents/[approvalId]/download` merender ulang PDF (`pdf-lib`) atau CSV secara deterministik dari `hitl_approvals.final_payload` dan `sku_price_updates`.
