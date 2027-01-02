# SettleGuard AI

**Autonomous marketplace settlement auditing, PMK 37/2025 tax compliance monitoring, and SKU margin protection for Indonesian UMKM sellers across Shopee and TikTok Shop — with Human-in-the-Loop (HITL) control.**

Built for **Tech League 2026 — GDG on Campus IPB University** (*Theme: Agentic Era: Human-AI Collaboration in the Digital Economy*).

- **Live Demo:** https://settleguard-ai-nu.vercel.app (zero login required)
- **Repository Hygiene:** `.env*` (except `.env.example`), `.scratch/`, and `.worktrees/` are explicitly excluded from version control via `.gitignore`.
- **Synthetic Data Guarantee:** All preset batches, seller identities, NPWP values, and shipping evidence photos are 100% synthetic (*Zero Real PII*).

---

## 1. Key Features

SettleGuard AI is a full-stack agentic system built on a 7-node LangGraph.js state machine—not a prompt-response chatbot. It decomposes high-level audit runs into deterministic financial computation, external tool execution, verification, and three sequential **HITL Gates**:

- **Permen UMKM No. 3/2026 Admin Discount Audit (Rule 1):** Checks marketplace admin fee deductions using integer basis points (Shopee `800 -> 400 bps`, TikTok Shop `650 -> 325 bps`) to detect missing 50% UMKM discounts.
- **COD Return Overcharge Check (Rule 2):** Flags returned COD orders (`is_cod_return = true`) where admin fee or shipping charges exceed `Rp0`.
- **Multimodal Shipping Forensics (Rule 3):** Extracts parcel weight and tracking metadata from **Shipping Evidence** photos using Gemini 2.5 Flash Vision (with Zod validation and deterministic fallback), then compares billed vs. actual courier rates via **Biteship Sandbox API** (4-second timeout + deterministic local fallback rate table tagged `local_fallback`).
- **PMK 37/2025 Tax Threshold Radar (Rule 4):** Tracks `ytd_prior_revenue_idr + batch.gross_revenue_idr` against the `Rp500.000.000` threshold (`SAFE`, `APPROACHING_THRESHOLD`, `EXCEEDED_THRESHOLD`) and calculates estimated PPh 22 above threshold at `0.5%` (`50 bps`, using integer math `Math.floor((excess * 50) / 10000)`).
- **SKU Margin Erosion Detection (Rule 5):** Identifies SKUs falling below the store's target margin floor (default `15.00%` / `1500 bps`) and computes a recommended selling price rounded up to the nearest `Rp500`.
- **Three Sequential HITL Gates:**
  - **Gate 1 — Dispute Pack:** Approve, edit (recorded as `human_override_diff`), or reject marketplace dispute findings and generate a **Dispute Pack** PDF (`pdf-lib`).
  - **Gate 2 — Tax Declaration (PMK 37/2025):** Approve, edit, or reject the UMKM revenue compliance statement and generate a **Tax Declaration** PDF (`pdf-lib`).
  - **Gate 3 — SKU Price Update:** Approve, edit, or reject per-SKU price adjustments isolated by `batch_id`, persisted to `sku_price_updates`, and exported as formula-injection-safe CSV.
- **Three Technical Moats:**
  1. **Adaptive Schema-Drift Normalizer:** Computes a SHA-256 `header_hash` over normalized CSV/Excel headers. Known schemas hit Neon `schema_mappings` with `0` LLM tokens; unseen headers trigger Gemini 2.5 Flash Structured Output once and are cached permanently for deterministic reuse.
  2. **Two-Layer Neuro-Symbolic Verifier:** Enforces `Rp0` tolerance between LLM-drafted `structured_numbers` and the integer `Deterministic Summary` (Layer 1), plus checks every `"Rp..."` currency literal in `narrative_text` against the deterministic whitelist (Layer 2). Retries up to 2 times with mismatch feedback before falling back to a verified deterministic template.
  3. **Per-Batch SHA-256 Audit Chain:** Records every agent node, deterministic tool call, and human override in `audit_logs` linked sequentially via `prev_hash -> curr_hash` (`GENESIS` at `batch_seq = 1`) with row-level `FOR UPDATE` locking and a public live verifier endpoint.
- **Dual-Pane Financial Workspace & 3D Agent Core:** 35% Deep Charcoal sticky console pairing an ultra-low-poly React Three Fiber Agent Core (`< 2,000` triangles, automatic WebGL error boundary, and manual **2D Lite** SVG toggle) with live SSE streaming logs, alongside a 65% Warm Cream panel housing KPI cards, the PMK 37/2025 radar, the **HITL Gate** drawer, Shipping Evidence modal, Recharts SKU margin chart, and SHA-256 Audit Chain inspector. The landing page (`/`) ships zero Three.js, WebGL, or Recharts bundles.

---

## 2. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework & Language** | Next.js 15 (App Router, `runtime = "nodejs"`, `maxDuration = 60`), React 19, TypeScript 5 |
| **Styling & Motion** | Tailwind CSS v4, Framer Motion |
| **3D & Visualization** | React Three Fiber (`@react-three/fiber`, `three`) ultra-low-poly Agent Core + SVG **2D Lite** fallback, Recharts |
| **Agent Orchestration** | LangGraph.js (`@langchain/langgraph`, `@langchain/core`) with persistent PostgreSQL checkpointing (`@langchain/langgraph-checkpoint-postgres`) |
| **AI & External Tools** | Google Gemini 2.5 Flash (`@langchain/google-genai`) with Zod Structured Output & Vision, Biteship Sandbox API (4s timeout + deterministic fallback) |
| **Database** | Neon PostgreSQL (`pg` pool, integer `BIGINT` Rupiah & `INT` basis points) |
| **Documents & Parsing** | `pdf-lib` (on-the-fly PDF generation), `papaparse` (CSV), `xlsx` (Excel) |
| **Validation & Testing** | Zod, Vitest (6 test suites, 70 tests) |
| **Deployment** | Vercel (`sin1` region aligned with Neon `aws-ap-southeast-1`) |

---

## 3. System Prerequisites

- **Node.js** `20+` (recommended LTS)
- **npm** `10+`
- **Neon PostgreSQL** database (SSL required; any PostgreSQL 15+ instance with `pgcrypto`/`gen_random_uuid()` also works)
- **Optional:** Google Gemini API key (`GEMINI_API_KEY`) for live Schema-Drift mapping, narrative drafting, and Vision extraction
- **Optional:** Biteship Sandbox API key (`BITESHIP_API_KEY`) for live courier rate checks

---

## 4. Environment Variables

Copy `.env.example` to `.env.local` and supply your values. Never commit `.env.local` or any real credential.

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `DATABASE_URL` | Yes | — | Neon PostgreSQL connection string (`sslmode=require`). |
| `GEMINI_API_KEY` | No | — | Google Gemini API key. When absent or failing/rate-limited, SettleGuard falls back cleanly to deterministic schema mapping, template narratives, and synthetic/local Vision metadata—never crashing with HTTP 500. |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier used for structured output and Vision extraction. |
| `BITESHIP_API_KEY` | No | — | Biteship Sandbox API key. When absent, timed out (>4s), or rate-limited, courier rate checks fall back deterministically to the local rate table (`source: "local_fallback"`). |
| `RATE_LIMIT_SALT` | Yes (prod) | — | Random secret salt used to hash visitor IPs with SHA-256 inside the Neon-backed `rate_limits` table. |

---

## 5. Getting Started

```bash
# 1. Clone the repository
git clone https://github.com/Rasshqa/settleguard-ai.git
cd settleguard-ai

# 2. Install dependencies
npm install

# 3. Configure local environment variables
cp .env.example .env.local
# Edit .env.local with your DATABASE_URL and RATE_LIMIT_SALT (Gemini & Biteship are optional)

# 4. Run idempotent database migrations (creates tables, indexes, and canonical schema seed)
npm run db:migrate

# 5. (Optional) Regenerate synthetic shipping evidence PNGs under public/demo/
npm run generate:evidence

# 6. Start the development server
npm run dev
```

Open `http://localhost:3000`.

### Verification Commands

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm test            # Vitest suites (6 suites / 70 tests)
npm run build       # Next.js production build
./scripts/verify.sh # Runs typecheck && test && build
```

---

## 6. Usage Example (API Quickstart)

All routes operate without login and isolate state per `batch_id` / `thread_id`. Replace `http://localhost:3000` with your deployed Vercel URL when testing live.

```bash
# 1. Start the standard synthetic demo batch ("Kopi Nusantara Sintetis")
UPLOAD_JSON=$(curl -s -X POST http://localhost:3000/api/v1/audits/upload \
  -H "Content-Type: application/json" \
  -d '{"use_demo": true, "preset": "standard"}')
echo "$UPLOAD_JSON"

BATCH_ID=$(echo "$UPLOAD_JSON" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.batch_id);")
THREAD_ID=$(echo "$UPLOAD_JSON" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.thread_id);")

# 2. Stream Phase 1 LangGraph execution via SSE until Gate 1 interrupt
curl -N "http://localhost:3000/api/v1/audits/${THREAD_ID}/stream"

# 3. Inspect persisted batch state, Deterministic Summary, and HITL Gate IDs
STATE_JSON=$(curl -s "http://localhost:3000/api/v1/audits/${THREAD_ID}/state")
GATE1_ID=$(echo "$STATE_JSON" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.hitl_approvals.find(g => g.gate_type === 'GATE_1_DISPUTE').id);")

# 4. Resolve Gate 1 (APPROVED | EDITED | REJECTED) with required Idempotency-Key
curl -s -X POST "http://localhost:3000/api/v1/hitl/${GATE1_ID}/resolve" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: quickstart-gate1-$(date +%s)" \
  -d '{"decision": "APPROVED", "reviewer_note": "Verified against synthetic waybills."}'

# 5. Download the on-the-fly Dispute Pack PDF (returns 409 if REJECTED or still pending)
curl -f -L "http://localhost:3000/api/v1/documents/${GATE1_ID}/download" -o dispute-pack.pdf

# 6. Verify the per-batch SHA-256 Audit Chain
curl -s "http://localhost:3000/api/v1/audit-logs/verify?batch_id=${BATCH_ID}"
```

Repeat step 4 & 5 for `GATE_2_TAX_PMK37` (returns PDF) and `GATE_3_SKU_PRICING` (returns formula-safe `text/csv`).

---

## 7. Demo Credentials / No-Login Access Instructions

SettleGuard AI requires **no login, no account creation, and no API keys from evaluators**. Every visitor operates inside an isolated `Settlement Batch` persisted in Neon PostgreSQL.

1. **Demo Utama (`preset: "standard"`):** Click **Coba Demo Instan (Tanpa Login)** on `/` (or launch from `/workspace`) to run the preloaded **Kopi Nusantara Sintetis** batch with 3 synthetic shipping evidence photos (`/demo/evidence-1.png` to `evidence-3.png`), covering missing Permen UMKM 3/2026 discounts, COD return overcharges, courier weight discrepancies, PMK 37/2025 threshold monitoring, and eroded SKUs.
2. **Demo Schema-Drift (`preset: "schema_drift"`):** Click **Uji Demo Schema-Drift** on `/` (or launch from `/workspace`) to test non-canonical Indonesian marketplace headers.
   - **Run 1:** New `header_hash` triggers AI schema inference (`cacheHit: false`) and stores the mapping in `schema_mappings`.
   - **Run 2:** Re-running the same preset hits the PostgreSQL cache (`cacheHit: true`) with `0` LLM tokens.
3. **Custom Upload:** Upload your own CSV or Excel (`.xlsx`) settlement report on `/workspace` along with optional parcel/scale photos (`.png`, `.jpeg`, `.webp`).
4. **2D Lite Mode:** Toggle **2D Lite** inside the left Agent Core panel on mobile or low-GPU devices; the preference persists in `localStorage` (`settleguard_2d_lite`).

> **Data Notice:** All bundled stores (`Kopi Nusantara Sintetis`), owner names (`Budi Santoso (Sintetis)`), addresses, tracking numbers, and NPWP (`00.000.000.0-000.000`) are entirely fictional. No real personal or merchant data is included in this repository.

---

## 8. License & Acknowledgments

### License

This project is released under the **MIT License**.

### Competition & Acknowledgments

- Developed for **Tech League 2026** organized by **Google Developer Group on Campus (GDGoC) IPB University**.
- Built with open-source libraries including Next.js (MIT), React (MIT), TypeScript (Apache-2.0), Tailwind CSS (MIT), Framer Motion (MIT), Three.js / React Three Fiber (MIT), Recharts (MIT), LangGraph.js / `@langchain/*` (MIT), `pg` (MIT), `pdf-lib` (MIT), `papaparse` (MIT), `xlsx` (Apache-2.0), `lucide-react` (ISC), `zod` (MIT), and Vitest (MIT).
- External platform services: Neon PostgreSQL, Vercel, Google Gemini API (`gemini-2.5-flash`), and Biteship Sandbox API.

### AI-Assisted Development Disclosure

In accordance with Tech League 2026 originality and transparency rules, core system architecture, domain modeling, financial rules, and integration decisions were directed by the SettleGuard AI team during the competition period, with AI coding assistants (such as Gemini/Claude-based tooling) used to accelerate scaffolding, test authoring, refactoring, and documentation review. All AI-assisted outputs were reviewed and verified by the team via automated typechecking, unit tests, and end-to-end smoke testing.

## Onboarding tim SettleGuard

Mulai di [START_HERE](docs/team/START_HERE.md), ikuti [setup lokal](CONTRIBUTING.md), lalu periksa [peta tugas](docs/team/TASK_MAP.md) dan [status implementasi](IMPROVEMENT_STATUS.md). [Roadmap](README_IMPROVEMENT.md) menjadi spesifikasi utama. Gunakan database uji lokal dan data sintetis saja untuk demo dan tes.

### Juri tanpa login

1. Dari beranda pilih **Coba Demo** di jendela tanpa sesi merchant. **Coba data contoh** tetap membuka preset cepat. Untuk akun toko gunakan **Masuk** di ruang kerja.
2. Pilih Normal, Retur COD, atau Selisih pencairan dan CSV, TSV, atau XLSX. Klik **Buat paket**, unduh pesanan dan pencairan, lalu unggah keduanya tanpa perubahan di sesi yang sama. Jangan gunakan data asli. ID pesanan acak. Dua pesanan sintetis, Shopee, omzet sebelumnya Rp0, target margin 20%.
3. Pada Retur COD, tinjau lalu setujui atau tolak tiga usulan tanpa catatan atau edit. Selisih admin Rp9.600 − Rp4.800 dan retur Rp1.001 + Rp5.000 menghasilkan Rp10.801 dalam simulasi. Setelah persetujuan, buka dokumen dan verifikasi riwayat. Selisih pencairan menunjukkan Rp43.998 dibanding Rp43.999 dan berhenti tanpa membuat audit.

Paket memakai MERCHANT_ORIGIN (origin HTTPS persis di produksi), RATE_LIMIT_SALT, DATABASE_URL dan skema yang sudah dimigrasikan. Cookie demo HttpOnly SameSite Strict menggantikan sesi preset sebelumnya dan sebaliknya. Akses berakhir 15 menit sejak paket pertama tanpa perpanjangan. Ini bukan penghapusan batch atau checkpoint. Hanya pasangan berkas yang diterbitkan server diterima sekali, maksimum 64 KiB per permintaan. Jika respons terputus, buat paket baru. Batas per jam UTC per sesi untuk paket/unggah/keputusan/baca adalah 6/10/24/120, batas global 30 kali masing-masing serta batas IP unggah yang sudah ada. Jalur paket memakai aturan dan draf deterministik. Tidak ada bukti foto atau format ekspor asli.

Uji browser setelah npm run build dengan PostgreSQL loopback disposable bernama *_test, Playwright, CHROMIUM_PATH dan sertifikat lokal QA_CERT serta QA_KEY. Jalankan `node tests/e2e/jury.cjs` pada port 31611. Harness meninggalkan audit sintetis di DB disposable.

#### Kapasitas demo anonim

`SG_GUEST_BATCH_LIMIT` membatasi jumlah batch tanpa toko yang tersimpan di satu database. Default 250 batch adalah batas awal konservatif untuk demo, bukan hasil pengukuran kapasitas server. Gunakan bilangan bulat 1–10000 yang sama di semua proses penulis. Nilai 0, kosong atau tidak valid menutup penerimaan batch anonim baru. Perubahan konfigurasi tidak menghapus data. Semua versi aplikasi yang menulis ke database harus memakai pemeriksaan ini sebelum batas dapat diandalkan.

Paket juri, preset cepat, batch lama tanpa toko dan impor lokal tanpa toko memakai kuota bersama, termasuk sesi kedaluwarsa, gagal atau belum selesai. Saat penuh, pembukaan audit baru ditolak dengan HTTP 503. Pembacaan hasil yang masih diizinkan, pengulangan permintaan idempoten yang sudah berhasil, pratinjau tanpa batch dan unggahan merchant tetap tersedia. Paket yang sudah diajukan tetap sekali pakai. Setelah kapasitas tersedia lagi, buat paket baru.

Transaksi PostgreSQL READ COMMITTED mengunci penerimaan anonim sebelum memeriksa jumlah batch dan menahan kunci sampai commit atau rollback. Merchant bertoko tidak mengambil kunci ini. Pantau `SELECT count(*) FROM settlement_batches WHERE store_id IS NULL` dan ukuran aktual database sebelum menaikkan batas. Batas ini tidak membatasi byte, jumlah checkpoint per thread, sesi atau tabel rate_limits. Retensi, cadangan dan penghapusan masih perlu keputusan manusia. Tidak ada penghapusan otomatis baru.
