# Laporan Baseline QA #4 (F01) — Rekam Dua Ukuran & Akses Keyboard

**Pemilik:** Fagian (`Fagian-01`) · **Target Tiket:** #4 (F01) · Prioritas P0 · Baseline QA
**Commit Baseline:** `bd5403a` (`main` — 31 Des 2026)
**Lingkup Pengujian:** `/`, `/workspace/[threadId]`, `docs/team/qa/`, `tests/e2e/`
**Lingkungan:** Node 26.15.0, Chromium 159.0 (Playwright 1.66.1), PostgreSQL 16.2 terisolasi lokal (DB `sg_qa_test`), `GEMINI_API_KEY=''`, `BITESHIP_API_KEY=''`.

---

## 1. Ringkasan Eksekutif

Pengujian baseline QA dilakukan pada commit `bd5403a` menggunakan data sintetis lokal (`standard` dan `schema_drift`) di dua ukuran viewport (390 px mobile emulasi dan 1280 px desktop) serta pengujian navigasi keyboard, indikator fokus, reduced motion, dan mode 2D Lite.

**Hasil Utama:**
- ✅ **Layout Responsive:** Tidak ada horizontal overflow (`scrollWidth === innerWidth`) di 390 px maupun 1280 px pada seluruh halaman (`/` dan `/workspace/[threadId]`).
- ✅ **Aksesibilitas Keyboard:** 12/12 tab stop pertama di workspace memiliki indikator fokus visual yang jelas (`outline` / `box-shadow`). Skip-link (`Langsung ke konten utama`) membesar dari 1×1 px ke 212×44 px saat menerima fokus keyboard.
- ✅ **Tap Target Size:** Semua tombol dan tautan yang terlihat berukuran minimum 44×44 px. Skip-link `Langsung ke konten utama` berukuran 1×1 px saat tersembunyi dan membesar menjadi 212×44 px ketika menerima fokus keyboard.
- ✅ **Bahasa & Aksesibilitas Web:** Dokumen menggunakan `lang="id"`, tidak ada tombol tanpa nama aksesibel, tidak ada elemen `<img>` tanpa `alt`.
- ✅ **Uji Freeze E2E:** 3/3 skenario `freeze.cjs` (`leakage`, `shipping`, `recover`) lulus 100%. 8 dokumen persetujuan berhasil diunduh (HTTP 200) dan 1 dokumen yang ditolak mengembalikan HTTP 409 (sesuai spesifikasi). Verifikasi Audit Chain mengembalikan `valid: true`.
- ⚠️ **Catatan Khusus 2D Lite (UI Lag):** Tepat setelah reload halaman workspace dengan `settleguard_2d_lite=1`, elemen tombol `AgentCoreWrapper` secara transient menunjukkan label lama `"Gunakan tampilan ringan 2D"` (aria-pressed `false`) selama ~300ms padahal canvas 3D sudah tidak dirender, sebelum akhirnya tersinkronisasi menjadi `"Gunakan tampilan 3D"` (`aria-pressed=true`).

---

## 2. Metrik Pengujian per Viewport & Skenario

### A. Landing Page (`/`)

| Viewport | Reduced Motion | WebGL Canvas | Overflow | Gagal Request | Focus Stops | Ukuran Target <44px |
|---|---|---|---|---|---|---|
| **390 px** | Non-aktif | Ya (Three.js Prism, `ssr:false`) | Tidak | 0 | 10/10 OK | 0 (kecuali skip-link tersembunyi) |
| **390 px** | Aktif | Ya (Animasi dijeda) | Tidak | 0 | 10/10 OK | 0 |
| **1280 px** | Non-aktif | Ya (Three.js Prism) | Tidak | 0 | 10/10 OK | 0 |

*Catatan:* Landing 1280 px dengan reduced motion belum diukur pada baseline ini. Toggle 2D Lite dan pemeriksaan reduced motion difokuskan pada workspace.

### B. Workspace (`/workspace/[threadId]`)

| Viewport | Preset Fixture | Potential Leakage | Shipping Discrepancy | Status Sesi | Decisions |
|---|---|---:|---:|---|---|
| **1280 px** | `schema_drift` | Rp285.450 | Rp0 | COMPLETED | APPROVED, APPROVED, APPROVED |
| **1280 px** | `standard` | Rp848.500 | Rp81.000 | COMPLETED | APPROVED, APPROVED, APPROVED |
| **390 px** | `standard` (recover) | Rp848.500 | Rp81.000 | COMPLETED | EDITED, REJECTED, APPROVED |

---

## 3. Hasil Perilaku Khusus (2D Lite & Reduced Motion)

1. **Fallback 3D ke 2D Lite Otomatis:**
   - Di `HeroScene3D` (landing) dan `AgentCore3D` (workspace), apabila `prefers-reduced-motion: reduce` aktif, rotasi dan pergerakan scanner langsung membeku (frozen) tanpa memicu error WebGL.

2. **Toggle Manual 2D Lite (`settleguard_2d_lite`):**
   - Menekan tombol **"Gunakan tampilan ringan 2D"** (baik via mouse klik maupun tombol **Enter** via keyboard) mengganti biner 3D Canvas dengan `AgentCore2D` secara instan (`AnimatePresence`).
   - Nilai tersimpan di `window.localStorage["settleguard_2d_lite"] = "1"`.
   - Persistensi berfungsi setelah page reload, tetapi terdapat **lag visual ~300ms** pada label aria-pressed sebelum UI re-render penuh.

---

## 4. Bukti Screenshot Baseline

Seluruh bukti screenshot baseline tersimpan dan terverifikasi di `docs/team/qa/` serta folder artefak pengujian:

- `docs/team/qa/leakage.png` — Skenario 1280 px `schema_drift` (Rp285.450 selisih, 0 ongkir).
- `docs/team/qa/shipping.png` — Skenario 1280 px `standard` (Rp848.500 selisih, Rp81.000 ongkir 3 foto resi).
- `docs/team/qa/recover.png` — Skenario 390 px mobile `standard` (alur edit klaim, tolak pajak, setujui harga).

*Catatan metodologi:* Pengujian 390 px menggunakan emulasi Chrome DevTools viewport, **bukan perangkat fisik**. Perangkat fisik Android/iOS belum diuji pada fase baseline ini.

---

## 5. Log Kesalahan & Peringatan

- `pageerror`: **0** pada seluruh alur.
- `console.error`: **1 peringatan minor** — HTTP 404 pada `/favicon.ico` (berkas favicon belum ada di direktori `public/`). Tidak mengganggu fungsionalitas aplikasi.

---

## 6. Pernyataan Kontribusi AI & Review Manusia

- **Pengujian & Eksekusi AI:** Hermes Agent menjalankan skrip otomatisasi Playwright headless, PostgreSQL lokal terisolasi, migrasi skema, pengumpulan metrik DOM/A11y, serta penyusunan laporan baseline ini.
- **Keputusan & Verifikasi Manusia:** Fagian (`Fagian-01`) mengarahkan lingkup pengujian #4, menyetujui penggunaan PostgreSQL lokal sekali pakai tanpa data penjual asli, dan memeriksa kembali laporan ini sebelum diajukan sebagai PR. Keputusan akhir untuk membuka PR dan menanggapi review Rashqa tetap milik Fagian.
