# TECHNICAL REQUIREMENTS & UI/UX SPECIFICATION (TRD)

## 1. Arsitektur Sistem
Sistem menggunakan arsitektur **Full-Stack Next.js 15 (TypeScript) di Vercel** agar hanya membutuhkan satu repositori, satu bahasa, dan satu pipeline deploy yang stabil serta bebas batas *trial* hingga Awarding (30 Januari 2027). *State* agen AI disimpan secara persisten di **Neon PostgreSQL**:

```text
[Browser: Next.js 15 App Router + Tailwind v4 + Framer Motion + Ultra-Light R3F]
       │  (Landing `/` tanpa Three.js | Dual-Pane `/workspace/[threadId]` reload-safe)
       │ REST API (JSON) & 2-Phase Stateless SSE Stream
       ▼
[Next.js Route Handlers (runtime="nodejs", maxDuration=60 + Fluid Compute) — Vercel]
       ├──► [Agent Engine: @langchain/langgraph + PostgresSaver]
       ├──► [LLM Provider: Gemini 2.5 Flash (@langchain/google-genai, Structured Output & Vision)]
       ├──► [External Tool: Biteship Sandbox API (timeout 4s + Local Deterministic Fallback)]
       ├──► [Document Engine: pdf-lib (pure-JS on-the-fly PDF) + Formula-Safe CSV Export]
       └──► [Database & Checkpointer: Neon PostgreSQL (shared pg Pool + db/schema.sql)]
```

## 2. Tech Stack & Dependency Utama
* **Frontend & Styling:** Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Framer Motion, `@react-three/fiber` + `@react-three/drei` (hanya di `/workspace`, *dynamic import* `ssr: false`), Lucide React, Recharts.
* **Backend & Agentic AI (Node.js runtime):** Next.js Route Handlers, Zod, `@langchain/langgraph`, `@langchain/langgraph-checkpoint-postgres`, `@langchain/google-genai` (default `gemini-2.5-flash` di semua node; optional env toggle untuk Pro).
* **Data, Parsing & Dokumen:** `pg` (connection `Pool` yang dibagi antara query aplikasi & `PostgresSaver`), `db/schema.sql` (migrasi satu kali via `npm run db:migrate`), `papaparse` (CSV), `xlsx` / SheetJS (Excel `.xlsx`), `pdf-lib` (100% pure JS, 0 dependensi native).
* **Kalkulasi Finansial:** Integer Rupiah murni (`BIGINT` di Neon, aritmetika integer / *basis points* di TypeScript, tanpa `float`).
* **Testing:** `vitest` (4 suite fokus pada pilar kritis).

## 3. API Endpoints Inti (Next.js Route Handlers)
Semua endpoint berada di `src/app/api/v1/**` dengan `export const runtime = "nodejs"` dan `maxDuration = 60` pada endpoint audit/streaming.

| Method | Endpoint | Fungsi |
| :--- | :--- | :--- |
| `POST` | `/api/v1/audits/upload` | Menerima `.csv`/`.xlsx` (maks. 200 baris, 2 MB) + maks. 3 foto terkompresi (total < 4 MB) beserta `store_context` opsional, atau `{ use_demo: true, preset: "standard" \| "schema_drift" }`. Menegakkan rate limit Neon (15 audit/jam per *hashed IP*). Mengembalikan `{ batch_id, thread_id }`. |
| `GET` | `/api/v1/audits/[threadId]/stream` | **2-Phase Stateless SSE:** Menjalankan LangGraph (`ingest` → `audit` → `draft` → `verifier` → berhenti di `interrupt()` Gate 1), mengalirkan event `node_start`, `tool_call`, `verifier_check`, `hitl_interrupt`, lalu **menutup koneksi SSE dengan rapi**. |
| `GET` | `/api/v1/audits/[threadId]/state` | Mengambil state lengkap reload-safe dari Neon: `batch`, `store_context`, `transactions`, `findings`, `deterministic_summary`, status 3 gerbang HITL, `sku_price_updates`, dan ringkasan integritas *hash chain*. |
| `POST` | `/api/v1/hitl/[approvalId]/resolve` | Menerima header `Idempotency-Key`, `decision` (`APPROVED` \| `EDITED` \| `REJECTED`), `edited_payload`, dan `reviewer_note`. Menjalankan `graph.invoke(new Command({ resume }))` secara sinkron (< 3 detik) dan mengembalikan state terbaru + status gate berikutnya. |
| `GET` | `/api/v1/documents/[approvalId]/download` | Menghasilkan dokumen secara deterministik ***on-the-fly*** langsung dari `hitl_approvals.final_payload` di Neon: PDF (`pdf-lib`) untuk Gate 1 (*Dispute Pack*) & Gate 2 (*Tax Declaration*), atau CSV tersanitasi *formula injection* untuk Gate 3 (*SKU Price Update*). |
| `GET` | `/api/v1/audit-logs/verify?batch_id=<uuid>` | Memverifikasi ulang seluruh rantai SHA-256 dari `GENESIS` hingga baris terakhir untuk `batch_id` tertentu (`valid: true/false`, `checked_count`, `broken_at_seq`). |

## 4. Keamanan, Rate Limit & Graceful Degradation
1. **Isolasi Tanpa Login:** Seluruh mutasi, perubahan harga SKU, dan *hash chain* terisolasi per `batch_id`. Tidak ada state global yang bisa saling menimpa antar pengunjung QR Poster atau juri.
2. **Batas Upload & Sanitasi:** Validasi ekstensi & ukuran di server dan kompresi gambar otomatis di klien (< 4 MB total agar aman di bawah limit 4,5 MB Vercel). Sanitasi karakter awal berbahaya (`=`, `+`, `-`, `@`) pada seluruh sel string ekspor CSV Gate 3.
3. **Rate Limit Berbasis Neon:** Tabel `rate_limits` membatasi maksimal **15 audit baru/jam per *hashed IP*** (tanpa Redis/Upstash dan tanpa CAPTCHA yang menghambat 1-klik juri).
4. **Graceful Degradation:**
   * Biteship Sandbox timeout (> 4 detik) / error → fallback ke tabel tarif deterministik lokal dengan flag `source: "local_fallback"`.
   * Gemini `429` / error sementara → retry 1x dengan *backoff* singkat lalu fallback ke template/normalizer deterministik sambil mencatat status jelas di console agar **tidak pernah HTTP 500**.
   * Seluruh secret hanya disimpan di Vercel Environment Variables + `.env.example` bersih di repo publik.

## 5. Panduan Desain UI/UX (Dual-Pane + Ultra-Light 3D Core)
Mengadaptasi estetika referensi **CryptoHub** agar terasa *premium fintech* sekaligus akrab bagi *seller* UMK:

### A. Sistem Warna & Tipografi
* **Canvas Primary (Warm Cream):** `#F7F5EE`
* **Accent Highlight (Electric Lime):** `#E2FA84`
* **Surface Dark (Deep Charcoal):** `#232323` & `#1A1A1A`
* **Text & Border:** `#18181B` (utama), `#6B7280` (sekunder), radius kartu `24px` (`rounded-3xl`), tombol *pill* (`rounded-full`).
* **Tipografi:** `Plus Jakarta Sans` (Heading & UI) + `JetBrains Mono` (nominal Rupiah, JSON *tool call*, SHA-256 hash).

### B. Halaman & Alur Navigasi (Reload-Safe)
1. **`/` (Landing Page Storytelling — Tanpa Three.js):**
   * *Hero (`#F7F5EE`):* Judul tegas, animasi *spring* Framer Motion, 2 CTA utama: **"Coba Demo Instan (Tanpa Login)"** dan **"Unggah Laporan Sendiri"**.
   * *Section 2 (`#E2FA84`):* Alur interaktif 3 Gerbang HITL.
   * *Section 3 (`#232323` Bento Grid):* 3 *Technical Moats* (Schema-Drift, Neuro-Symbolic Rp0 Diff, Per-Batch Hash Chain).
   * Super ringan untuk *in-app browser* Instagram dari QR Code poster.
2. **`/workspace` (Entry Upload & 2 Preset Demo) & `/workspace/[threadId]` (Dual-Pane Live Workspace):**
   * Menyediakan 2 tombol preset (**Demo Utama** & **Demo Schema-Drift**) serta form unggah `.csv`/`.xlsx` + hingga 3 foto bukti + editor cepat `store_context`.
   * **Kolom Kiri (~35%, Dark `#1A1A1A`):**
     * **3D Agent Core (`@react-three/fiber` + `@react-three/drei`):** Geometri *low-poly* (`< 2.000` triangles, `dpr={[1, 1.5]}`, tanpa *shadow map* / *post-processing*), di-load via `next/dynamic(..., { ssr: false })`. Reaktif terhadap SSE: *Idle* (netral lembut), *Auditing* (`#E2FA84`), *HITL Pause* (`#F59E0B`), *Approved* (`#10B981`). Dibungkus **ErrorBoundary + deteksi WebGL otomatis** yang jatuh mulus ke animasi SVG/CSS 2D + tombol **"2D Lite"** untuk menjamin 60fps saat *screen-share* Zoom.
     * **Live Agent Reasoning Console:** Stream real-time node, badge *tool call* + JSON input/output, indikator `Schema-Drift` vs `Cache Hit`, `Biteship Live` vs `Local Fallback`, dan `Neuro-Symbolic Verifier: Rp0 Diff`.
   * **Kolom Kanan (~65%, Warm Cream `#F7F5EE`):**
     * KPI Summary Cards, **PMK 37/2025 Tax Threshold Radar** (`Rp0 – Rp500 Juta`, 3 zona warna), **3-Step HITL Action Strip**, dan 3 tab utama: **(1) Temuan Audit & Bukti Foto Resi**, **(2) Simulasi Margin SKU**, dan **(3) Tamper-Evident Audit Trail (SHA-256)** dengan tombol **"Verifikasi Rantai Hash"**.
   * **HITL Review Drawer:** Menampilkan badge verifikasi Rp0, editor kontekstual sesuai gate (narasi banding Gate 1, identitas fiktif toko/NPWP & teks PMK 37/2025 Gate 2, tabel harga SKU dengan hitung ulang margin deterministik *live* Gate 3), 3 tombol aksi (**Approve & Eksekusi**, **Simpan Edit & Approve**, **Reject**), serta tombol **Download PDF / Export CSV** segera setelah disetujui.
   * **Mobile Responsive:** Kolom bertumpuk/tab rapi untuk pengunjung QR Poster di ponsel.

## 6. Strategi Testing (Vitest + Live Smoke Checklist)
4 suite unit/integration terfokus pada pilar berisiko tinggi:
1. `audit-rules.test.ts` — Verifikasi aritmetika integer Rupiah untuk ke-5 rumus regulasi.
2. `neuro-symbolic-verifier.test.ts` — Selisih Rp1 ditolak, Rp0 lolos, angka regulasi (`3/2026`, `37/2025`, `50%`) tidak memicu *false positive*, fallback deterministik aktif setelah 2x retry.
3. `hash-chain.test.ts` — Rantai SHA-256 per `batch_id` valid dari `GENESIS` dan modifikasi 1 karakter payload terdeteksi `valid: false`.
4. `hitl-idempotency.test.ts` — Request ganda dengan `Idempotency-Key` sama tidak mengeksekusi aksi dua kali; `REJECTED` tetap maju; `EDITED` menyimpan `human_override_diff`.
