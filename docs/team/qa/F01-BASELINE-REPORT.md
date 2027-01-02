# Laporan Baseline QA #4 (F01) — Rekam Dua Ukuran & Akses Keyboard

**Pemilik:** Fagian (`Fagian-01`) · **Target Tiket:** #4 (F01) · Prioritas P0 · Baseline QA
**Commit Baseline:** `bd5403a` (`main` — 31 Des 2026)
**Commit Pengukuran Ulang:** `2808c29` (`feat/fagian/4-baseline-qa` sesudah merge `origin/main`/PR #39)
**Lingkup Pengujian:** `/`, `/workspace/[threadId]`, `docs/team/qa/`, `tests/e2e/`
**Lingkungan:** Node 26.15.0, Chromium 159.0 (Playwright 1.66.1), PostgreSQL 16.2 lokal (DB `sg_qa_test`), `GEMINI_API_KEY=''`, `BITESHIP_API_KEY=''`.

---

## 1. Ringkasan Eksekutif

Baseline diukur pada `bd5403a` dengan data sintetis lokal (`standard`, `schema_drift`)
di dua ukuran (390 px emulasi, 1280 px desktop), keyboard/fokus, reduced motion dan 2D Lite.
Pengukuran ulang dilakukan di commit `2808c29` (branch PR sesudah merge `origin/main` + PR #39)
untuk memenuhi revisi review; artefaknya ada di [`f01/`](f01/README.md).

**Hasil Utama:**

- ✅ **Layout Responsive:** Tidak ada horizontal overflow (`scrollWidth === innerWidth`) di 390 px maupun 1280 px pada `/` dan `/workspace/[threadId]`.
- ✅ **Aksesibilitas Keyboard:** 12/12 tab stop pertama di workspace punya indikator fokus terlihat; 10/10 tab stop di landing (desktop & 390 px).
- ✅ **Tap Target:** Semua tombol/tautan terlihat ≥44×44 px. Skip-link `Langsung ke konten utama` 1×1 px saat tersembunyi, 212×44 px saat menerima fokus.
- ✅ **Bahasa & A11y Web:** `lang="id"`, tidak ada tombol tanpa nama aksesibel, tidak ada `<img>` tanpa `alt`, landmark `header`/`main` ada.
- ✅ **Uji Freeze E2E:** 3/3 skenario `freeze.cjs` lulus; 8 unduhan dokumen HTTP 200, 1 unduhan keputusan REJECTED → HTTP 409; audit chain `valid: true`.
- ⚠️ **Temuan (dicatat, bukan diperbaiki di F01):** `/favicon.ico` → 404; lag ~300 ms label toggle 2D Lite tepat setelah reload.

---

## 2. Metrik Pengujian

### A. Landing Page (`/`)

| Viewport | Reduced Motion | Canvas WebGL | Overflow | Gagal Request | Focus Stops | Target <44px |
|---|---|---|---|---|---|---|
| 390 px | nonaktif | Tidak sampai tombol pemindaian diklik (perilaku baru #38/#39) | Tidak | 0 | 10/10 OK | 0 (kecuali skip-link tersembunyi) |
| 390 px | aktif | Tidak; 3D dinonaktifkan, tombol jadi `Lihat ilustrasi pemindaian` | Tidak | 0 | 10/10 OK | 0 |
| 1280 px | nonaktif | Tidak sampai tombol `Lihat animasi pemindaian 3D` diklik; setelah klik canvas muncul | Tidak | 0 | 10/10 OK | 0 |
| 1280 px | aktif | Tidak; setelah klik muncul teks `Animasi dinonaktifkan sesuai pengaturan perangkat.` | Tidak | 0 | 10/10 OK | 0 |

Perilaku 3D landing berubah karena #38/#39: fallback statis ditampilkan lebih dulu dan
canvas baru di-mount setelah tombol pemindaian diklik. Run baseline awal (`bd5403a`)
masih me-mount canvas langsung; itu bukan regresi, hanya perubahan desain setelah merge.

*Metodologi:* 390 px adalah emulasi viewport Chromium, **bukan perangkat fisik**.

### B. Workspace (`/workspace/[threadId]`)

| Viewport | Preset | Potential Leakage | Shipping Discrepancy | Status | Decisions |
|---|---|---:|---:|---|---|
| 1280 px | `schema_drift` | Rp285.450 | Rp0 | COMPLETED | APPROVED ×3 |
| 1280 px | `standard` | Rp848.500 | Rp81.000 | COMPLETED | APPROVED ×3 |
| 390 px | `standard` (recover) | Rp848.500 | Rp81.000 | COMPLETED | EDITED, REJECTED, APPROVED |

Pengukuran ulang `2808c29`: semua affordance di atas masih lulus (overflow, fokus, toggle 2D Lite).

---

## 3. 2D Lite, Reduced Motion, dan Reproduksi

| Skenario | Langkah | Hasil aktual |
|---|---|---|
| Reduced motion landing 1280 px | Set `prefers-reduced-motion: reduce`, buka `/` | Tanpa overflow; tombol berubah menjadi `Lihat ilustrasi pemindaian`; setelah diklik muncul `Animasi dinonaktifkan sesuai pengaturan perangkat.`; tidak ada canvas |
| Toggle 2D Lite | Buka workspace, klik `Gunakan tampilan ringan 2D` | Canvas hilang, `AgentCore2D` tampil, `localStorage.settleguard_2d_lite = "1"`, label jadi `Gunakan tampilan 3D` |
| Persistensi 2D Lite | Reload halaman | Tetap 2D; label sempat salah ~300 ms lalu sinkron (lihat temuan) |
| Keyboard | Tab, Enter | Indikator fokus terlihat di semua tab stop; toggle dapat dioperasikan dengan Enter |
| Reduced motion workspace 1280 px | Set `prefers-reduced-motion: reduce`, buka workspace `standard` | Tanpa overflow. Dua tangkapan kanvas berjarak 1,5 dtk identik (sha256 `917a5f8b0344`) → gerak berhenti; mode normal dua tangkapan berbeda (`b804662bde20` vs `624d2c9d481e`). Bukti `f01/core3d.json` + `f01/core3d-*.png`. |

---

## 4. Provenance Bukti

- Tiga screenshot di `docs/team/qa/` — `leakage.png`, `shipping.png`, `recover.png` —
  **sudah ada di base `bd5403a`** dan berasal dari run #13 (Astra/Rashqa). Blob SHA ketiganya
  identik antara `bd5403a` dan head PR ini, jadi **tidak diklaim** sebagai hasil run Fagian.
- Bukti run Fagian sendiri ada di [`f01/`](f01/README.md): `revisi.json`, `landing-interaction.json`,
  screenshot landing normal/reduced, dan `probe.cjs` yang menjalankannya.

---

## 5. Log Kesalahan

- `pageerror`: 0 di seluruh alur.
- `console.error`: 1 — HTTP 404 `/favicon.ico` (tidak ada ikon di `public/`).

---

## 6. Pernyataan Kontribusi AI & Review Manusia

- **Bantuan AI (Hermes Agent):** menjalankan skrip Playwright headless untuk pengukuran 390/1280 px, keyboard, reduced motion, dan 2D Lite; menyiapkan PostgreSQL lokal sementara (`sg_qa_test`) dan `sg_test`; menulis draf laporan dan artefak `f01/`.
- **Diverifikasi manusia (Fagian, `Fagian-01`):** lingkup pengujian, persetujuan penggunaan DB lokal sekali pakai tanpa data penjual, pemeriksaan hasil sebelum PR, dan keputusan atas review.
- **Belum diverifikasi atau diuji:** perangkat fisik, browser selain Chromium, provider live, review akhir Rashqa.

---

## 7. Reproduksi & Dua Run Berbeda

Ada dua database lokal sekali pakai yang dipakai, keduanya loopback `127.0.0.1` dan tanpa data penjual:

| Run | Database | Perintah | Hasil |
|---|---|---|---|
| Unit/integrasi Vitest | `sg_test` | `DATABASE_URL=postgresql://postgres@127.0.0.1:5432/sg_test npm test` | 16 file / 125 tes lulus (1 Jan 2027) |
| E2E browser Playwright | `sg_qa_test` | `dropdb/createdb`, `npm run db:migrate`, `next start`, lalu `tests/e2e/freeze.cjs` dan probe `f01/probe.cjs` | 3/3 skenario freeze lulus; metrik `f01/revisi.json` |

Langkah reproduksi:

```bash
# 1. PostgreSQL lokal sudah jalan di 127.0.0.1:5432
createdb -h 127.0.0.1 -U postgres sg_qa_test
export DATABASE_URL=postgresql://postgres@127.0.0.1:5432/sg_qa_test
export GEMINI_API_KEY='' BITESHIP_API_KEY='' RATE_LIMIT_SALT="$(openssl rand -hex 32)"
npm ci && npm run db:migrate && npm run build
npx next start -H 127.0.0.1 -p 31588 &
QA_OUT=/tmp/f01 NODE_PATH=<playwright> CHROMIUM_PATH=/usr/bin/chromium node tests/e2e/freeze.cjs
QA_OUT=/tmp/f01 NODE_PATH=<playwright> CHROMIUM_PATH=/usr/bin/chromium node docs/team/qa/f01/probe.cjs
```

Pemeriksaan kualitas lain di `2808c29`: `npm run typecheck`, `npm run lint`, `npm run build` lulus.
