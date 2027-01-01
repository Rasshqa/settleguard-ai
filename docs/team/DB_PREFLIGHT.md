# Pemeriksaan skema sebelum freeze · #13

Tahan pergantian versi sampai `npm run db:preflight` lulus pada target aplikasi. Verify menjalankan perintah ini setelah migrasi pada PostgreSQL sementara di CI. Operator perlu memeriksa target staging secara terpisah sebelum mengalihkan trafik.

## Pemeriksaan baca-saja

Jalankan dari root checkout kandidat dengan dependensi dev terpasang. Sediakan `DATABASE_URL` melalui environment proses dari pengelola rahasia. Cocokkan branch database, database, role dan search path dengan aplikasi. Gunakan sesi baca-saja. Hindari mencetak URL, cookie, isi respons atau token ke log. Perintah ini meminta variabel shell eksplisit. Skrip migrasi juga dapat memuat `.env.local` dan `.env`.

```bash
npm run db:preflight
```

- Exit 0 dan `[db:preflight] OK` berarti objek yang diperiksa tersedia. Exit 1 menghentikan rilis. Salin hanya nama objek yang dilaporkan atau kategori kegagalan koneksi ke bukti review.
- [Kontrak](../../db/preflight.sql) membaca katalog dalam transaksi `READ ONLY`. Cakupannya tabel domain dan checkpoint, tipe kolom sesi, tanda terima upload, audit dan HITL, keberadaan default yang diperlukan, indeks sesi dan kepemilikan, keunikan gate serta SKU dan trigger transisi yang aktif. Perbarui kontrak saat kandidat mengubah objek tersebut.
- Pemeriksaan ini tidak membaca isi batch, menilai isi fungsi trigger, atau membuktikan bahwa izin tulis, data historis dan pemulihan checkpoint sudah benar. Verifikasi ketiganya secara terpisah.

## Urutan untuk operator staging

1. Catat commit kandidat serta target yang sudah disamarkan. Jalankan preflight sebelum perubahan. Jika koneksi gagal, periksa konfigurasi dan izin baca katalog. Jika ada selisih skema, hentikan rollout dan cocokkan daftar dengan [db/schema.sql](../../db/schema.sql) pada commit yang sama.
2. Siapkan titik pemulihan dan salinan isolasi sesuai prosedur tim. Uji migrasi di salinan terlebih dahulu. Catat jumlah dan identitas batch secara privat. Periksa duplikasi pasangan pemilik dan kunci upload, gate aktif per batch serta pasangan approval dan SKU sebelum menambahkan indeks unik. Eskalasi selisih ke Rashqa. Pertahankan batch lama tanpa pemilik.
3. Setelah persetujuan perubahan, jadwalkan jeda tulis. Gunakan koneksi migrator langsung ke target yang sudah diverifikasi. Pada target baru atau kompatibel, `npm run db:migrate` menerapkan SQL domain dan seed, lalu menjalankan `PostgresSaver.setup()` secara terpisah. Tahap kedua dapat gagal setelah tahap pertama tersimpan. Untuk target parsial, tinjau selisih DDL dan backfill bersama Rashqa. Terapkan hanya delta domain yang disetujui dalam satu transaksi dengan penghentian saat galat. Periksa checkpoint secara terpisah. Hindari penghapusan batch dan eksekusi ulang buta saat ada konflik objek.
4. Kembali ke konfigurasi aplikasi dan jalankan preflight lagi. Bandingkan batch lama dengan catatan sebelum migrasi. Bila salah satu pemeriksaan gagal, tahan versi sebelumnya dan jalankan rencana pemulihan yang disetujui. Jalankan pengujian otomatis hanya pada database lokal sementara.
5. Sesudah persetujuan uji staging, buka **Coba data contoh** dalam sesi baru. Periksa `POST /api/v1/audits/upload` untuk preset `standard` menghasilkan HTTP 201 dan 25 pesanan. Dalam sesi yang sama, `GET /api/v1/audits/{thread_id}/state` harus mengembalikan HTTP 200 untuk batch yang baru dibuat. Sesi lain harus menerima 404. Uji ini membuat batch sintetis dan perlu izin tulis terpisah. Catat commit, status, jumlah pesanan dan keputusan manusia di PR.

## Reproduksi lokal

Ikuti [setup lokal](../../CONTRIBUTING.md) dengan database loopback kosong berakhiran `_test`. Setelah `npm run db:migrate`, jalankan `npm run db:preflight` dan `npm test -- tests/db-preflight.test.ts`. Fixture memakai schema terisolasi, 17 batch sintetis dan koneksi pemeriksaan dengan transaksi baca-saja. Tes membandingkan seluruh batch sebelum dan sesudah preflight pada skema lama, lengkap dan rusak sebagian.
