# LANGGRAPH.JS AGENT ARCHITECTURE & TOOLS SPECIFICATION

## 1. Agent State Definition (`SettleGuardState` — TypeScript)
State disimpan secara persisten di Neon PostgreSQL menggunakan `@langchain/langgraph-checkpoint-postgres` (`PostgresSaver` berbagi `pg` Pool dengan aplikasi) agar proses *pause* (`interrupt()`) dan *resume* (`Command({ resume })`) tetap aman lintas *serverless invocation* dan *refresh* browser. Tidak ada `raw_csv_path` lokal karena seluruh data transaksi dimuat dari Neon via `batch_id`.

```ts
import { Annotation } from "@langchain/langgraph";

export const SettleGuardState = Annotation.Root({
  batch_id: Annotation<string>,
  thread_id: Annotation<string>,
  marketplace: Annotation<string>,
  schema_mapping: Annotation<Record<string, string>>,
  schema_cache_hit: Annotation<boolean>,
  // Hasil deterministik (Source of Truth — integer Rupiah & basis points)
  deterministic_summary: Annotation<{
    total_orders: number;
    gross_revenue_idr: number;
    total_leakage_idr: number;
    admin_discount_leakage_idr: number;
    cod_return_leakage_idr: number;
    shipping_discrepancy_idr: number;
    ytd_prior_revenue_idr: number;
    ytd_total_revenue_idr: number;
    tax_status: "SAFE" | "APPROACHING_THRESHOLD" | "EXCEEDED_THRESHOLD";
    estimated_pph22_idr: number;
    eroded_sku_count: number;
  }>,
  findings: Annotation<Array<Record<string, unknown>>>,
  // Draf terstruktur yang dihasilkan LLM (dipisahkan angka vs narasi)
  dispute_draft: Annotation<Record<string, unknown>>,
  tax_draft: Annotation<Record<string, unknown>>,
  pricing_draft: Annotation<Record<string, unknown>>,
  // Status Two-Layer Neuro-Symbolic Verifier
  verification_passed: Annotation<boolean>,
  verification_errors: Annotation<string[]>,
  retry_count: Annotation<number>,
  verifier_fallback: Annotation<boolean>,
  // Keputusan 3 Gerbang HITL
  hitl_decisions: Annotation<Record<string, {
    decision: "APPROVED" | "EDITED" | "REJECTED";
    final_payload?: Record<string, unknown>;
    human_override_diff?: Record<string, unknown>;
    reviewer_note?: string;
  }>>,
});
```

## 2. Alur LangGraph.js (7-Node State Machine + 2-Phase Stateless SSE)

```text
[POST /api/v1/audits/upload] -> Simpan transaksi & store_context ke Neon -> return { batch_id, thread_id }

[GET /api/v1/audits/[threadId]/stream]  (Phase 1 — SSE stream sampai Gate 1 interrupt lalu tutup rapi)
   │
   ▼
(1) ingest_and_normalize_node
    └─ Hitung SHA-256 header_hash. Cache hit di Neon -> 0 token LLM.
       Jika baru (Schema Drift) -> Gemini 2.5 Flash Structured Output (Zod) sekali -> simpan ke schema_mappings.
   │
   ▼
(2) deterministic_audit_node  [TOOL CALLING — INTEGER RUPIAH / BPS]
    ├─ Rule 1: Permen UMKM 3/2026 (Shopee 800->400 bps, TikTok 650->325 bps)
    ├─ Rule 2: Retur COD (expected admin = 0, expected shipping = 0)
    ├─ Rule 3: Shipping Forensics (Gemini 2.5 Flash Vision + Biteship Sandbox 4s timeout / local_fallback)
    ├─ Rule 4: PMK 37/2025 Tax Threshold Radar (ytd_prior + batch.gross vs Rp500.000.000; PPh 22 = 0,5% = 50 bps kelebihan)
    └─ Rule 5: SKU Margin Erosion (< 1500 bps -> rekomendasi harga dibulatkan ke atas kelipatan Rp500)
   │
   ▼
(3) draft_action_plans_node  [STRUCTURED OUTPUT — GEMINI 2.5 FLASH]
    └─ Hasilkan JSON Zod yang memisahkan structured_numbers & narrative_text untuk Gate 1, Gate 2, dan Gate 3.
       (Retry 1x jika Gemini 429; jika tetap gagal -> teruskan ke verifier untuk template deterministik).
   │
   ▼
(4) neuro_symbolic_verifier_node  [MOAT: ANTI-HALUSINASI 0% + NO-CRASH FALLBACK]
    ├─ Lapis 1: Semua structured_numbers wajib identik (selisih Rp0) dengan deterministic_summary.
    ├─ Lapis 2: Setiap literal mata uang "Rp..." di narrative_text wajib cocok dengan whitelist deterministik
    │           (angka non-mata uang seperti "3/2026", "37/2025", "50%" diabaikan).
    ├─ JIKA GAGAL & retry_count < 2 ──► kembali ke (3) dengan feedback mismatch spesifik.
    ├─ JIKA MASIH GAGAL setelah 2x retry ──► pakai verified deterministic template (verifier_fallback = true).
    └─ Simpan seluruh 3 draf ke tabel hitl_approvals:
       Gate 1 = 'ACTIVE_PENDING', Gate 2 & 3 = 'QUEUED_PENDING' -> update batch status = 'WAITING_HITL'.
   │
   ▼
(5) hitl_gate_1_dispute  ──► interrupt({ gate: "GATE_1_DISPUTE", approval_id, draft })  [SSE DITUTUP RAPI]
    └─ Resume [POST /api/v1/hitl/[approvalId]/resolve]:
       • APPROVED / EDITED -> Catat human_override_diff (jika EDITED), aktifkan Dispute Pack PDF (pdf-lib on-the-fly),
         append Hash-Chained Audit Log, aktifkan Gate 2 ('ACTIVE_PENDING').
       • REJECTED -> Lewati PDF, catat Audit Log, otomatis lanjut ke Gate 2.
   │
   ▼
(6) hitl_gate_2_tax  ──► interrupt({ gate: "GATE_2_TAX_PMK37", approval_id, draft })
    └─ Resume [POST /api/v1/hitl/[approvalId]/resolve]:
       • APPROVED / EDITED -> Catat diff (jika EDITED), aktifkan PMK 37/2025 Tax PDF (pdf-lib on-the-fly),
         append Hash-Chained Audit Log, aktifkan Gate 3 ('ACTIVE_PENDING').
       • REJECTED -> Lewati PDF, catat Audit Log, otomatis lanjut ke Gate 3.
   │
   ▼
(7) hitl_gate_3_pricing  ──► interrupt({ gate: "GATE_3_SKU_PRICING", approval_id, draft })
    └─ Resume [POST /api/v1/hitl/[approvalId]/resolve]:
       • APPROVED / EDITED -> Simpan harga terisolasi per batch_id ke sku_price_updates,
         aktifkan Export CSV (sanitasi formula injection), append Hash-Chained Audit Log.
       • REJECTED -> Lewati update SKU, catat Audit Log.
       • Tandai batch status = 'COMPLETED'.
   │
   ▼
[END]
```

## 3. Daftar Deterministic Tools & Fallback Strategy
1. `lookupOrInferSchema(headers, marketplace)`: Cek tabel `schema_mappings` berdasarkan SHA-256 `header_hash`. Hanya memanggil **Gemini 2.5 Flash Structured Output (Zod)** bila `header_hash` belum ada (*Schema Drift*).
2. `checkBiteshipRate(origin, destination, weightGram, courier)`: Memanggil **Biteship Sandbox API** (`fetch` + `AbortSignal.timeout(4000)`). Jika timeout atau *rate-limited*, otomatis fallback ke tabel tarif deterministik lokal sambil mencatat `source: "local_fallback"` di *Audit Chain* agar *live demo* 100% anti-gagal.
3. `extractWeighingEvidence(imageUrl)`: Menggunakan **Gemini 2.5 Flash Vision** dengan skema Zod ketat (`weight_gram: int`, `tracking_number: string`, `confidence: number`). Bila API gagal sementara setelah 1x retry, catat fallback tanpa menggagalkan audit.
4. `appendAuditChainLog(batchId, actor, actionType, payload)`: Di dalam transaksi PostgreSQL dengan `SELECT id FROM settlement_batches WHERE id = $1 FOR UPDATE`, menghitung `batch_seq` dan `SHA-256` dari `prev_hash` (`GENESIS` untuk entri pertama), lalu menyimpan baris baru secara atomik.
5. `generateArtifact(approvalId)`: Dipanggil *on-the-fly* saat unduhan: merender PDF resmi (**Dispute Pack** / **Tax Declaration**) dengan **`pdf-lib`** pure-JS, atau CSV tersanitasi *formula injection* untuk **SKU Price Update**, langsung dari data *verified* di Neon PostgreSQL.

## Agent skills

### Issue tracker

GitHub Issues is authoritative. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five canonical triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context repo with root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.

## Wajib untuk semua coding agent

1. Identifikasi manusia yang dibantu dari pernyataannya (Rashqa, Arsa, Fagian). Bila belum jelas, tanyakan. Jangan simpulkan dari akun mesin.
2. Baca README.md, AGENTS.md, README_IMPROVEMENT.md (spesifikasi utama), GLOSSARY.md, ADR terkait, docs/team/START_HERE.md dan docs/team/roles/<NAMA>.md. Cek status Git, branch, diff, PR dan GitHub Issues yang ditugaskan kepadanya.
3. Kerjakan hanya tiket assignee tersebut. Bila tergantung owner lain, tandai BLOCKED pada issue, tautkan dependency dan beri tahu owner. Jangan ubah modul atau kontrak mereka secara sepihak.
4. Sebelum coding jelaskan dalam Bahasa Indonesia tujuan, file, konsep yang harus dipahami, langkah dan acceptance criteria. Minta manusia mengarahkan dan meninjau perubahan. Manusia harus mampu menjelaskan kontribusinya.
5. Gunakan fixture sintetis, uji perubahan kritis mulai dari tes gagal, catat hasil dan kontribusi AI di PR serta log tim. Dilarang push langsung ke main, auto-merge, mengakses database produksi atau deploy tanpa koordinasi Rashqa.
