# Uji freeze lokal

Gunakan gabungan revisi #23, #24, #25, #27, #28, #29 dan perubahan #13. Branch #13 sendiri belum memiliki route sesi yang dibutuhkan. Pakai checkout tanpa .env.local, PostgreSQL sekali pakai di loopback dengan nama berakhiran _test dan data sintetis. Pastikan DATABASE_URL sudah diekspor sebelum menjalankan migrasi. Jangan gunakan koneksi produksi.

Buka terminal pertama di root repo, lalu jalankan perintah berikut.

```bash
export GEMINI_API_KEY='' BITESHIP_API_KEY=''
export RATE_LIMIT_SALT="$(openssl rand -hex 32)"
npm ci
npm run db:migrate
npm run build
npm run start -- -H 127.0.0.1 -p 31588
```

Buka terminal kedua dari checkout yang sama. Gunakan Playwright terpisah dari lockfile aplikasi. Contoh di Linux dengan Chromium lokal.

```bash
qa_tools="$(mktemp -d)"
npm install --prefix "$qa_tools" playwright@1.66.1
NODE_PATH="$qa_tools/node_modules" CHROMIUM_PATH="$(command -v chromium)" node tests/e2e/freeze.cjs
```

Harness membuat tiga batch, memakai cookie sesi lokal, menunggu respons server, memeriksa hasil keputusan, unduhan dan rantai audit. Screenshot masuk ke .scratch/qa secara default. Periksa isi sebelum membagikan. Hentikan server setelah pengujian dan gunakan database sementara yang baru saat mengulang.

### Login dan laporan merchant (#36)

Gunakan database uji dan kunci provider kosong seperti di atas. Untuk pengujian development, ekspor `MERCHANT_ORIGIN=http://127.0.0.1:31590` di kedua terminal dan mulai dengan `npm run dev -- -H 127.0.0.1 -p 31590`. Untuk build production gunakan reverse proxy HTTPS lokal dan `MERCHANT_ORIGIN=https://127.0.0.1:31590` agar cookie Secure berfungsi. Jalankan dari root proyek.

```bash
NODE_PATH="$qa_tools/node_modules" CHROMIUM_PATH="$(command -v chromium)" node --import tsx tests/e2e/merchant.cjs
```

Harness membuat akun @example.test dengan stub email dan token sekali pakai serta tiga keanggotaan sementara. Chromium menguji login, Viewer, Owner CSV, Accountant XLSX, hasil WAITING_HITL dan logout. Gunakan QA_OUT untuk menyimpan screenshot formulir sintetis.

Gunakan templat di /workspace. Satu baris per order_id unik, marketplace shopee atau tiktok_shop, tanggal teks YYYY-MM-DD, quantity positif, is_cod_return true/false atau 1/0. Kolom IDR wajib bilangan bulat hingga 12 digit. Hanya net_payout_idr boleh negatif dan cogs_idr harus positif. Belum mendukung profil omzet sebelumnya, lampiran atau pemetaan kolom bebas.
