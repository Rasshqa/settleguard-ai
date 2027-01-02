# Keputusan teknis pra-freeze · #13

**Tahan rilis publik dan migrasi produksi.** Kandidat dipakai untuk demo sintetis lokal dan review. Rashqa belum memberi persetujuan rilis. Tidak ada PR yang otomatis digabung.

## Uji ulang setelah #39

Pada 1 Januari 2027, [#7](https://github.com/Rasshqa/settleguard-ai/issues/7) dan [#12](https://github.com/Rasshqa/settleguard-ai/issues/12) masih terbuka. Ulangi verifikasi pada revisi akhir setelah kedua dependensi diterima dan minta keputusan Rashqa.

[Runner lokal](../../tests/e2e/README.md) sebelumnya membuat batch lewat klien API. Saat Playwright menyimulasikan HTTP 429 untuk unggahan dari halaman, ketiga skenario lama tetap lulus. Dengan intersepsi yang sama, runner baru gagal pada tombol pertama karena mengharapkan HTTP 201. Simulasi hanya dipakai untuk kontrol negatif.

Tanpa intersepsi, Chromium menyelesaikan 3/3 batch sintetis pada build produksi lokal dari main setelah #39. Kedua tombol di `/workspace` membuka preset yang sesuai pada lebar 1280 px. Tombol utama di `/` pada lebar 390 px membuka laporan standar. Setelah muat ulang, perubahan klaim, penolakan pajak dan persetujuan harga tersimpan. Ketiga rantai audit valid. Lima PDF dan tiga CSV berisi data dengan tipe yang sesuai. Unduhan pajak yang ditolak mengembalikan HTTP 409.

Node 26, PostgreSQL 18 lokal, Playwright 1.66.1 dan Chromium headless. Instalasi bersih dari cache, migrasi, typecheck, lint, 125/125 tes dan build lulus. Kedua perintah `npm audit` (penuh dan `--omit=dev`) melaporkan nol temuan dengan [batas cakupan SheetJS](../../vendor/README.md). Pengujian memakai fallback lokal dan emulasi viewport. Perangkat fisik, provider langsung dan review manusia masih menunggu.

## Revisi pra-freeze yang diperiksa sebelum integrasi

| Perubahan | Bukti |
|---|---|
| Workflow dan gate database | [#23](https://github.com/Rasshqa/settleguard-ai/pull/23) 368283a |
| Isolasi sesi | [#24](https://github.com/Rasshqa/settleguard-ai/pull/24) 872d776 |
| Provider | [#25](https://github.com/Rasshqa/settleguard-ai/pull/25) 4e218c8, log kontribusi 65a1331 |
| Runtime | [#27](https://github.com/Rasshqa/settleguard-ai/pull/27) c67cf41 |
| Integritas keputusan dan pemulihan | [#28](https://github.com/Rasshqa/settleguard-ai/pull/28) 51de72f |
| Kontrak progres SSE | [#29](https://github.com/Rasshqa/settleguard-ai/pull/29) f511292 |

Branch #13 memakai #27 sebagai dasar. Untuk uji gabungan, terapkan perubahan aplikasi dan tes dari #29 termasuk #24 dan #28, serta #25, pada checkout sementara dari kandidat ini. Jangan menerapkan riwayat itu dua kali. Setelah review, periksa ulang diff setiap PR terhadap main dan bangun kembali hasil integrasi yang sebenarnya.

## Kriteria rilis

- Jalankan [preflight skema](DB_PREFLIGHT.md) pada database yang akan dipakai kandidat. Tahan pergantian versi jika hasilnya gagal. CI memeriksa PostgreSQL sementara milik workflow.
- Perbarui spreadsheet runtime dengan paket resmi dan buktikan instalasi bersih. Hasil [audit](DEPENDENCIES.md) tidak menyisakan high atau critical yang diketahui pada kandidat. Tes memeriksa versi SheetJS dan pembacaan workbook. Batas sumber daya importer #14 tetap terpisah.
- Tinjau [register aturan](../rules/REVIEW.md) dan bukti kontrak toko di luar demo. Jangan menjanjikan hak pengembalian atau nominal pajak final. Simulasi harus dijelaskan sebagai simulasi.
- Gunakan [prosedur browser](../../tests/e2e/README.md) untuk validasi lintas sesi, keputusan serta unduhan pada integrasi final. Uji perangkat fisik, provider live dan pemulihan checkpoint representatif di staging belum dilakukan.
- Pastikan reviewer manusia selain penulis memeriksa setiap PR, termasuk migrasi aditif, keunikan gate dan SKU, efek retry, dan perubahan runtime major. Periksa duplikasi data sebelum indeks unik. Jangan mengubah data lama tanpa rencana pemulihan.
- Cek penerimaan #7 dan #12, validasi ulang CI pada commit integrasi, lalu minta keputusan rilis Rashqa. Riwayat seller tetap ditahan sampai #16 dan #17.

## Bukti lokal

PostgreSQL lokal terpisah, provider kosong, Node 26.15.0. npm ci, npm ls --all, migrasi, typecheck, lint dan build lulus pada cabang #13 serta checkout gabungan. Setelah penambahan fixture aturan, typecheck dan npm test kembali lulus dengan 82/82 tes pada cabang dan 112/112 tes pada gabungan. npm audit penuh serta --omit=dev melaporkan 0 temuan pada lockfile baru.

Playwright 1.66.1 di Chromium headless menjalankan data sintetis pada build gabungan, tinggi viewport 850 px. Setiap skenario memakai sesi baru, mode ringan 2D, reduced motion, tombol Enter untuk membuka drawer, pemeriksaan lebar dan verifikasi rantai log. Ketiga batch mencapai COMPLETED. Delapan unduhan tersedia dan satu unduhan yang ditolak memberi HTTP 409. Tidak ada error JavaScript yang teramati. Lebar 390 px adalah emulasi, bukan perangkat fisik.

| Skenario dan screenshot | Lebar | Potensi total | Bagian ongkir | Keputusan |
|---|---:|---:|---:|---|
| [Kolom berubah](qa/leakage.png) | 1280 | Rp285.450 | Rp0 | Tiga persetujuan |
| [Bukti ongkir](qa/shipping.png) | 1280 | Rp848.500 | Rp81.000 | Tiga persetujuan |
| [Pemulihan setelah reload](qa/recover.png) | 390 | Rp848.500 | Rp81.000 | Edit klaim, tolak pajak, setujui harga |

Percobaan pertama salah mengharapkan bukti pengiriman pada schema_drift. Inspeksi fixture menunjukkan 12 transaksi tanpa foto, sedangkan standard memiliki 25 transaksi dan tiga foto. Uji akhir memeriksa keduanya, termasuk tidak munculnya selisih ongkir saat bukti absen.
