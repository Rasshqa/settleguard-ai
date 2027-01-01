# Kontribusi tim

Gunakan Git, gh CLI, Node 22, npm dan PostgreSQL lokal (CI memakai 17). Mulai dari clone baru tanpa .env.local atau koneksi produksi. Gunakan akun PostgreSQL lokal dengan izin membuat database uji.

```bash
git clone https://github.com/Rasshqa/settleguard-ai.git
cd settleguard-ai
git switch main
git pull --ff-only
npm ci
createdb -h 127.0.0.1 sg_test
export DATABASE_URL=postgresql://127.0.0.1:5432/sg_test
export GEMINI_API_KEY='' BITESHIP_API_KEY=''
npm run db:migrate
npm run db:preflight
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Vitest memeriksa DATABASE_URL dari shell sebelum memuat suite. Gunakan PostgreSQL di 127.0.0.1 atau localhost dengan nama berakhiran _test tanpa parameter URL. Guard ini tidak berlaku untuk db:migrate. Periksa target sebelum migrasi. [Prosedur freeze](docs/team/DB_PREFLIGHT.md) menjelaskan pemeriksaan skema dan langkah operator jika ada selisih.

Bila sg_test sudah tersedia, pastikan database tersebut khusus pengujian dan lewati createdb. Gunakan autentikasi PostgreSQL lokal sesuai mesin. Ulangi export di setiap shell. Akses http://localhost:3000 dengan preset sintetis. Migrasi dan tes menulis data. Jangan gunakan data penjual atau kunci layanan asli.

## Satu issue per branch

Periksa git status dan [instruksi awal](docs/team/START_HERE.md). Pada checkout bersih, perbarui main dengan git pull --ff-only. Buat feat/<owner>/<nomor>-<slug> atau fix/<owner>/<nomor>-<slug>. Contoh untuk Arsa setelah memeriksa #3:

```bash
git switch -c feat/arsa/3-batas-idr
npm test -- audit-rules
git diff --check
```

Jalankan semua validasi di atas sebelum review. Stage hanya file tiket, periksa git diff --cached, commit dan git push -u origin HEAD. Buat Draft PR jika belum selesai. Gunakan Closes #nomor saat seluruh kriteria terpenuhi. Cantumkan AI, bagian yang dibantu, keputusan dan verifikasi manusia di PR dan [log](docs/team/AI_CONTRIBUTION_LOG.md). Sertakan bukti sintetis yang sudah disensor. Minta satu reviewer manusia selain author. Dilarang auto-merge, push langsung ke main dan deploy tanpa koordinasi Rashqa.

### Demo sesi (#2)

Di branch #2 jalankan migrasi lokal sebelum mencoba preset. Batch lama tanpa pemilik tidak dapat diklaim. Browser baru membuat sesi baru. Hanya preset standard dan schema_drift diterima di build produksi. Kolom profil dari klien diabaikan. Custom demo dan upload hanya untuk data sintetis saat npm run dev dengan SG_LOCAL_IMPORT=1 dan database loopback. Saat menjalankan hasil build lokal, tetapkan RATE_LIMIT_SALT sementara dari generator acak dan gunakan host lokal. Jangan menyimpan nilainya di Git.
