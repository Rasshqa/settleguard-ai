# Uji freeze lokal

Gunakan kandidat yang sudah memuat #39. Pakai checkout tanpa file env lokal, PostgreSQL sekali pakai di loopback dengan nama berakhiran `_test` dan data sintetis. Ekspor `DATABASE_URL` khusus pengujian sebelum menjalankan migrasi. Gunakan database baru saat mengulang agar kuota demo tersedia.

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

Di `/workspace`, runner menekan **Cek variasi kolom** dan **Cek laporan standar** dalam sesi terpisah. Di beranda lebar 390 px, runner menekan **Coba data contoh** pada bagian teratas. Setiap tombol harus menghasilkan HTTP 201 dan membuka halaman batch yang sama dengan respons unggahan.

Chromium membaca status, dokumen dan hasil verifikasi lewat `fetch` dari halaman agar sesi pengguna berlaku untuk seluruh alur. Runner memeriksa keputusan setelah reload, ukuran dan tipe PDF/CSV, HTTP 409 untuk dokumen yang ditolak serta rantai audit. Screenshot masuk ke `.scratch/qa` secara default. Periksa isi sebelum membagikan dan hentikan server setelah pengujian.
