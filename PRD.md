# PRODUCT REQUIREMENTS DOCUMENT (PRD) — SETTLEGUARD AI

## 1. Ringkasan Produk
**SettleGuard AI** adalah aplikasi web *Autonomous Financial & Compliance Agent* berbasis **Full-Stack Next.js 15 (TypeScript) + LangGraph.js + Neon PostgreSQL** untuk *seller* UMK multi-marketplace (Shopee & TikTok Shop) di Indonesia. Aplikasi ini mengaudit kebocoran margin dari laporan *settlement* secara otomatis, memverifikasi bukti visual ongkir, memantau batas bebas pajak PPh 22 (PMK 37/2025), dan mengeksekusi aksi pemulihan margin melalui 3 gerbang persetujuan manusia (*Human-in-the-Loop*).

Seluruh akses publik berjalan **tanpa login** dengan isolasi penuh per `batch_id` agar aman untuk pengujian juri Preliminary, pemindaian QR Poster Instagram (11–19 Januari 2027), dan *Live Demo* Final (17 Januari 2027).

## 2. Target Pengguna Utama
* **Primary Persona:** Pemilik UMK / Admin Keuangan Toko Online (omzet Rp10 juta – Rp40 juta/bulan) yang berjualan di Shopee & TikTok Shop dengan volume 300–2.000 pesanan/bulan.
* **Pain Points:** Format CSV/Excel tiap marketplace berbeda dan sering berubah; potongan biaya layanan/retur COD sulit dilacak manual; risiko salah hitung batas omzet Rp500 juta (PPh 22); pembuatan berkas banding memakan waktu.

## 3. Fitur Utama, 5 Rumus Regulasi & 3 Technical Moats

### A. Core Features
1. **Multi-Marketplace Settlement Ingestion & 2 Preset Demo:**
   * Unggah file **`.csv` dan `.xlsx`** (maks. 200 baris / 2 MB) + hingga **3 gambar bukti resi/timbangan** terkompresi di sisi klien (total payload < 4 MB).
   * **2 Preset Demo 1-Klik (Built-in Synthetic Bundle sejak H1):**
     * **Demo Utama (`standard`):** Toko fiktif **"Kopi Nusantara Sintetis"** (NPWP `00.000.000.0-000.000`, `ytd_prior_revenue_idr = Rp442.000.000` sehingga total YTD menjadi ~`Rp480.000.000` / ~96% batas PMK 37/2025), ~25 baris gabungan Shopee & TikTok + 3 gambar bukti timbangan/resi sintetis (`public/demo/evidence-1.png` s.d. `evidence-3.png`).
     * **Demo Schema-Drift (`schema_drift`):** ~12 baris dengan nama kolom marketplace yang sengaja diubah (mis. `"ID Orderan"`, `"Biaya Layanan Platform"`, `"Potongan Ekspedisi"`) untuk mendemonstrasikan Moat #1 secara langsung.
   * Jika file unggahan pengguna tidak memiliki kolom HPP (`cogs_idr`), sistem memakai estimasi HPP default (65% dari *gross*) yang dapat disesuaikan pada `store_context` dan ditandai eksplisit (`cogs_estimated: true`).
2. **Autonomous Audit Engine (5 Rumus Deterministik — Integer Rupiah / Basis Points):**
   Seluruh kalkulasi uang disimpan dalam `BIGINT` dan dihitung di modul murni `src/lib/rules/audit-rules.ts` tanpa *floating-point*:
   * **Aturan 1 — Permen UMKM 3/2026 (Diskon Biaya Admin 50%):** Tarif dasar platform (`Shopee 8% = 800 bps`, `TikTok Shop 6,5% = 650 bps`), diskon UMK 50% → tarif seharusnya `400 bps` / `325 bps`. Jika `admin_fee_idr > expected_admin_fee_idr` pada pesanan non-retur → `ADMIN_DISCOUNT_MISSING`.
   * **Aturan 2 — Retur COD (`is_cod_return = true`):** Pesanan retur COD memiliki `expected_admin_fee_idr = 0` dan `expected_shipping_idr = 0`. Potongan > Rp0 → `COD_RETURN_OVERCHARGE`.
   * **Aturan 3 — Shipping Forensics (Vision + Biteship Sandbox / Fallback):** Gemini 2.5 Flash Vision membaca `tracking_number` dan `weight_gram` dari foto resi/timbangan; tarif dibandingkan melalui **Biteship Sandbox API** (timeout 4 detik) dengan fallback otomatis ke tabel tarif lokal deterministik (`source: "local_fallback"`). Jika `shipping_charged_idr > expected_shipping_idr` → `SHIPPING_DISCREPANCY`.
   * **Aturan 4 — PMK 37/2025 (Batas PPh 22 Rp500.000.000/tahun):** `ytd_total = store_context.ytd_prior_revenue_idr + batch.gross_revenue_idr`. 3 zona status: `SAFE` (< Rp400 jt), `APPROACHING_THRESHOLD` (Rp400 jt – Rp500 jt → rekomendasikan Surat Pernyataan UMKM), dan `EXCEEDED_THRESHOLD` (> Rp500 jt → estimasi PPh 22 `0,5% = 50 bps` atas kelebihan omzet).
   * **Aturan 5 — SKU Margin Erosion (Gate 3):** Margin bersih per SKU = `(gross - cogs - admin_fee - shipping_charged) / gross`. Jika `< 15%` (`1500 bps`), hitung rekomendasi harga baru dibulatkan ke atas kelipatan `Rp500` agar margin pulih `≥ 15%` → `MARGIN_EROSION`.
3. **PMK 37/2025 Tax Threshold Radar:** Memantau akumulasi omzet bruto terhadap batas bebas pungutan PPh 22 (Rp500 juta/tahun) dengan progress bar 3 zona.
4. **Live Agent Reasoning Console & 3D Agent Core:** Dual-pane workspace dengan streaming SSE real-time (2-phase stateless), log JSON *tool call*, status cache vs *schema drift*, status *Biteship Live* vs *Local Fallback*, dan komponen 3D Three.js ringan dengan fallback 2D otomatis serta tombol **2D Lite**.

### B. 3 Gerbang Human-in-the-Loop (HITL) — Semua Aktif di MVP
Begitu *Neuro-Symbolic Verifier* lolos, ketiga draf disimpan sekaligus ke database agar dapat dipratinjau di UI (`Gate 1 = ACTIVE_PENDING`, `Gate 2 & 3 = QUEUED_PENDING`). Eksekusi berjalan berurutan:
1. **HITL Gate 1 — Dispute & Appeal Execution:** Agen menyusun draf kronologi banding + bukti temuan → **PAUSE** → User dapat **Approve**, **Edit**, atau **Reject**. Jika `APPROVED`/`EDITED`, sistem mengaktifkan unduhan **Dispute Pack PDF** (*on-the-fly* dengan `pdf-lib` langsung dari `final_payload` di Neon) + mencatat *Audit Chain*. Jika `REJECTED`, dokumen tidak dibuat dan alur otomatis lanjut ke Gate 2.
2. **HITL Gate 2 — Tax Compliance Declaration:** Agen menyusun draf Surat Pernyataan UMKM (PMK 37/2025) berdasarkan `store_context` & *Tax Threshold Radar* → **PAUSE** → User dapat **Approve**, **Edit** identitas fiktif toko/NPWP & narasi, atau **Reject**. Jika `APPROVED`/`EDITED`, sistem mengaktifkan unduhan **Tax Declaration PDF** (*on-the-fly* `pdf-lib`) + mencatat *Audit Chain*. Jika `REJECTED`, alur otomatis lanjut ke Gate 3.
3. **HITL Gate 3 — SKU Margin Protection Pricing:** Untuk SKU dengan margin bersih `< 15%`, agen menampilkan tabel rekomendasi harga baru → **PAUSE** → User dapat **Approve**, **Edit** harga per SKU (margin dihitung ulang secara deterministik *live*), atau **Reject**. Jika `APPROVED`/`EDITED`, perubahan disimpan terisolasi per `batch_id` ke `sku_price_updates` + tersedia **Export CSV Price Update** (tersanitasi dari *CSV formula injection*) + mencatat *Audit Chain*.

> Setiap keputusan `EDITED` diterima sebagai *human override* dengan mencatat selisih sebelum vs sesudah (`human_override_diff`) di `audit_logs`.

### C. 3 Technical Moats (Keunggulan Rekayasa)
1. **Adaptive Schema-Drift Normalizer:** Menggunakan SHA-256 `header_hash` dari header CSV/Excel. Jika sudah ada di Neon, diproses deterministik (0 token LLM / *Cache Hit*). Jika berubah (*Schema Drift*), Gemini 2.5 Flash Structured Output dipanggil sekali untuk memetakan kolom ke *canonical schema* dan menyimpannya ke Neon.
2. **Two-Layer Neuro-Symbolic Verification Loop:** Semua kalkulasi uang memakai integer Rupiah / *basis points*. Validator memeriksa **2 lapis** (toleransi **Rp0**): (1) seluruh field angka di JSON terstruktur wajib identik dengan `deterministic_summary`; (2) setiap literal **`Rp...`** di dalam teks narasi wajib ada dalam *whitelist* hasil deterministik (mengabaikan angka regulasi seperti `3/2026` atau `37/2025`). Jika gagal, retry maks. **2x** dengan feedback mismatch; jika masih gagal, jatuh mulus ke *verified deterministic template* (`verifier_fallback: true`).
3. **Per-Batch Hash-Chained Audit Trail + Idempotent HITL:** Setiap `batch_id` memiliki rantai hash SHA-256 sendiri dari `GENESIS` dengan transaksi *row-lock* (`SELECT ... FOR UPDATE`) agar aman diakses paralel tanpa login. Setiap gerbang HITL dilindungi `Idempotency-Key` agar klik ganda/retry tidak pernah mengeksekusi aksi dua kali.

---

## 4. Rencana Kerja & Sprint 12 Hari (25 Des 2026 – 6 Jan 2027)
**Komposisi Tim:** 1 Full-Stack AI Engineer (Dev) + 2 Product, Research, & Creative Specialists (Non-Dev A & Non-Dev B). Implementasi teknis dipecah ke **6 tiket vertikal** (`.scratch/settleguard-mvp/issues/01..06`).

| Hari | Tanggal | Fokus Dev (1 Orang — Full-Stack Next.js) | Fokus Non-Dev A & B (2 Orang) |
| :--- | :--- | :--- | :--- |
| **H1–H2** | 25–26 Des | Tiket 01–02: Setup Next.js 15 + Neon DDL + built-in synthetic demo + Per-batch Hash Chain & Vitest, Schema-Drift Normalizer + 5 Aturan Audit & Vitest. | Audit/sempurnakan dataset sintetis (CSV & 3 gambar bukti resi/timbangan) & riset kutipan IEEE untuk Proposal. |
| **H3–H5** | 27–29 Des | Tiket 03–04: LangGraph.js + `PostgresSaver` + 2-Layer Verifier + 2-Phase SSE + Live Console, seluruh 3 Gerbang HITL (`pdf-lib`, `sku_price_updates`, CSV export, idempotency & Vitest). | Draft Proposal Teknis Bab B, C, E, F (Latar Belakang, Solusi, Rencana, Dampak) + Surat Pernyataan Orisinalitas. |
| **H6–H8** | 30 Des – 1 Jan | Tiket 05: Landing Page Storytelling (Cream/Lime/Charcoal, Framer Motion, 0 Three.js) + Dual-Pane Workspace + Tax Radar + Ultra-Light 3D Core (2D fallback). | Desain **Poster Karya 4:5** (`1080x1350 px`) senada + lengkapi Diagram Arsitektur & ERD (Next.js + LangGraph.js + Neon) untuk Proposal Bab D. |
| **H9–H10** | 2–3 Jan | Tiket 06: Deploy produksi Vercel + Neon, rate limit & fallback test, semua 4 suite Vitest hijau, tombol *1-Click Demo* & *Schema-Drift Demo*. | Finalisasi format Proposal (Times New Roman 12, margin 4-3-3-3), ambil 3–6 *screenshot* aplikasi live untuk Lampiran Proposal. |
| **H11** | 4 Jan | Freeze fitur, rapikan `README.md` (9 poin wajib) & pastikan repo GitHub Public bersih (tanpa `.scratch/` atau `.env`). | Rekam **Video Demonstrasi 1-Take** (2 menit 15 detik, 1080p) + buat QR Code Poster yang mengarah ke Live URL tanpa login. |
| **H12** | 5–6 Jan | *Smoke test* penuh desktop & mobile + refresh mid-HITL + verifikasi hash chain & siapkan data cadangan. | **Submit seluruh berkas ke Dashboard Peserta maksimal 6 Jan 2027 pukul 20:00 WIB** (buffer 4 jam sebelum lock 23:59 WIB). |
