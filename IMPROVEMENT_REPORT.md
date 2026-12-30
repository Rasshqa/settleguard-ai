# Phase 0 — SettleGuard AI

## A. Ringkasan
Basis d379eeb pada main. Perubahan lokal sebelumnya disimpan terpisah. PR onboarding tidak memasukkan kode fitur.

## B. Temuan
[Alur aktual](docs/architecture-current.md) dan [target](docs/architecture-target.md) membedakan demo dari layanan merchant. [Status](IMPROVEMENT_STATUS.md) menyebut bukti per requirement.

## C. Perubahan
AGENTS, README, roadmap, panduan kontribusi, docs/agents, docs/team, dokumen Phase 0 dan .github. Kontrak aplikasi tetap.

## D. Bukti uji
npm install lulus pada pemeriksaan awal. Dari worktree bersih dan PostgreSQL lokal sekali pakai tanpa provider, npm ci, npm run db:migrate, npm run typecheck, npm run lint, npm test (78/78, 7 suite) dan npm run build semuanya lulus. next lint memberi peringatan deprecation. Snapshot kerja sebelumnya mencatat 97/97 dari 8 suite dan Chromium 390/1280 dengan data sintetis. Hasil itu tidak memvalidasi commit baru atau perangkat fisik.

## E. Keamanan
Gunakan data sintetis dan DB lokal khusus. Tinjau isolasi demo #2, approval #5, alat #6 dan parser #14 sebelum memperluas akses. Tidak ada persetujuan penggunaan produksi.

## F. Keuangan dan audit
Angka simulasi memerlukan matriks #3 dan sumber #7. Review chain lokal saat integrasi. Estimasi tidak membuktikan kerugian pulih.

## G. Agen
LangGraph berhenti untuk tiga keputusan. Pemulihan checkpoint dan event masih perlu #5 dan #9.

## H. Kendala
Akses Projects belum tersedia. Setelah validasi lokal, periksa CI hosted, risiko dependensi, review manusia, QA dan aturan seller. Riwayat ditahan.

## I. Kesimpulan
Baseline selesai. Freeze 5 Januari 2027 bergantung pada #13. Belum ada keputusan rilis.
