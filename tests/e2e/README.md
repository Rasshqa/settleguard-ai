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

Untuk menguji koneksi putus dan audit gagal, gunakan server lokal di atas dan ekspor DATABASE_URL yang sama di terminal kedua. Skrip mengubah status satu batch demo yang baru dibuat pada database uji.

```bash
NODE_PATH="$qa_tools/node_modules" CHROMIUM_PATH="$(command -v chromium)" node tests/e2e/failed-audit.cjs
```
