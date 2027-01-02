# Revisi review #4 (F01) — bukti run Fagian

Bukti ini diambil ulang di branch `feat/fagian/4-baseline-qa` sesudah merge `origin/main`
(`eeff4cf`, PR #39) ke branch, lalu build ulang. Semua data sintetis, tanpa data
penjual dan tanpa kunci provider.

## Lingkungan

- Commit saat pengukuran: lihat `revisi.json` + `git rev-parse HEAD` (branch `feat/fagian/4-baseline-qa` sesudah merge `origin/main`)
- Node 26.15.0, Chromium 159.0, Playwright 1.66.1
- PostgreSQL 16.2 lokal, DB `sg_qa_test` (sekali pakai, dimigrasi dari nol)
- `GEMINI_API_KEY=''`, `BITESHIP_API_KEY=''`, `RATE_LIMIT_SALT` acak
- Server: `next start -H 127.0.0.1 -p 31588`

## Perintah yang dijalankan

```bash
npm ci
npm run db:migrate        # DATABASE_URL=postgresql://postgres@127.0.0.1:5432/sg_qa_test
npm run build
npm start -- -H 127.0.0.1 -p 31588
# sesudah server hidup:
NODE_PATH=<playwright-1.66.1> CHROMIUM_PATH=/usr/bin/chromium node docs/team/qa/f01/probe.cjs
```

## Hasil yang diamati

| Pengujian | Hasil |
|---|---|
| Landing `/` 1280 px, motion normal | Tanpa overflow. Tombol `Lihat animasi pemindaian 3D` ada. Canvas baru muncul setelah tombol diklik. |
| Landing `/` 1280 px, `prefers-reduced-motion: reduce` | Tanpa overflow. Tombol berubah jadi `Lihat ilustrasi pemindaian`. Setelah diklik muncul teks `Animasi dinonaktifkan sesuai pengaturan perangkat.` dan **tidak ada** canvas WebGL. |
| Landing `/` 390 px, reduced motion | Perilaku sama; 390 px adalah emulasi viewport. |
| Keyboard landing | 10/10 tab stop punya indikator fokus terlihat (box-shadow/outline), desktop dan ponsel. |
| Workspace 1280 px `standard` | Tanpa overflow; canvas 3D ada sampai toggle 2D Lite ditekan. |
| Workspace 1280 px `standard` + reduced motion | Tanpa overflow. Gerak inti 3D berhenti: dua tangkapan berjarak 1,5 dtk identik (sha256 `917a5f8b0344`), sedangkan mode normal berbeda (`b804662bde20` vs `624d2c9d481e`). Lihat `core3d.json`, `core3d-reduced-a/b.png`. |
| Workspace 1280 px `schema_drift` | Tanpa overflow. |
| Workspace 390 px `standard` | Tanpa overflow (`scrollWidth === 390`). |
| `tests/e2e/freeze.cjs` dijalankan ulang di `2808c29` | 3/3 lulus: leakage 1280 `schema_drift` Rp285.450/Rp0 APPROVED×3; shipping 1280 `standard` Rp848.500/Rp81.000 APPROVED×3; recover 390 `standard` Rp848.500/Rp81.000 EDITED,REJECTED,APPROVED. Screenshot: `leakage-run-fagian.png`, `shipping-run-fagian.png`, `recover-run-fagian.png`. |

## Artefak

- `revisi.json` — keluaran mentah probe (overflow, canvas, status fokus, error)
- `landing-interaction.json` — perilaku tombol pemindaian sebelum/sesudah klik, normal vs reduced motion
- `landing-1280.png`, `landing-1280-reduced.png` — tampilan awal 1280 px
- `landing-1280-normal-after-click.png`, `landing-1280-reduced-after-click.png` — sesudah tombol diklik
- `probe.cjs`, `core3d_motion.cjs` — skrip yang dijalankan (salinan; Playwright dipasang terpisah dari lockfile aplikasi)
- `core3d.json`, `core3d-normal-a/b.png`, `core3d-reduced-a/b.png` — bukti gerak inti 3D normal vs reduced motion
- `leakage-run-fagian.png`, `shipping-run-fagian.png`, `recover-run-fagian.png` — screenshot dari run Fagian sendiri di `2808c29`

## Keterbatasan

- Hanya Chromium; Firefox/Safari dan perangkat fisik belum diuji.
- Nilai `canvas=false` pada landing di probe berbeda dari run baseline awal karena `origin/main`
  sesudah #39 mengubah `HeroScene3D` menjadi fallback statis sampai tombol pemindaian diklik.
  Itu perubahan desain, bukan regresi.
- Tiga screenshot `docs/team/qa/{leakage,recover,shipping}.png` adalah bukti lama dari #13
  (blob identik dengan `bd5403a`); tidak diklaim ulang sebagai hasil run Fagian.
