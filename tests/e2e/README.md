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

Gunakan templat di /workspace. Satu baris per order_id unik, marketplace shopee atau tiktok_shop, tanggal teks YYYY-MM-DD, quantity positif, is_cod_return true/false atau 1/0. Kolom IDR wajib bilangan bulat hingga 12 digit. Hanya net_payout_idr boleh negatif dan cogs_idr harus positif. Urutan kolom boleh berbeda. Nama kolom wajib sama persis dan unik. Satu tahun dan satu marketplace per file. Lampiran belum didukung.

### Simulasi unduh lalu unggah

Masuk dengan akun uji Owner atau Accountant, pilih toko dan nomor contoh 1–9999. Unduh CSV atau XLSX. Unduhan tidak membuat batch. Pilih Shopee untuk nomor ganjil atau TikTok Shop untuk nomor genap. Nomor genap menukar posisi dua kolom pertama. Masukkan omzet sebelumnya 499900000 dan target margin 15, lalu unggah file yang baru diunduh. HPP per pesanan sudah ada di file. Jangan gunakan identitas pribadi.

Untuk laporan lain, masukkan omzet kumulatif semua kanal dari awal tahun sampai sebelum periode file, termasuk angka 0 hanya jika dikonfirmasi. Target margin wajib persen bulat 1–95. Hasil adalah simulasi dengan aturan aplikasi dan profil pajak belum diverifikasi.

Ekspektasi di bawah dihitung manual dari tiga pesanan tiap file. Pesanan pertama dikenai 8% atau 6,5% dengan selisih separuh biaya admin. Pesanan kedua memiliki biaya retur COD sebesar admin ditambah ongkir. Pesanan ketiga tanpa selisih. Estimasi uji memakai 0,5% atas kelebihan omzet kumulatif dari Rp500 juta. Angka pembanding hanya ada di tes dan dokumentasi.

| Contoh | Omzet file | Selisih admin | Retur COD | Total selisih | Estimasi |
|---|---:|---:|---:|---:|---:|
| 1 | 270000 | 4800 | 6001 | 10801 | 850 |
| 2 | 290000 | 4550 | 6002 | 10552 | 950 |
| 7 | 390000 | 9600 | 6007 | 15607 | 1450 |

### Pilih detail transaksi Excel

Contoh XLSX sintetis nomor 2 memiliki lembar Summary dan Detail. Unduh lalu pilih file. Tombol unggah belum aktif sebelum lembar dipilih. Pilih Summary untuk melihat penolakan, kemudian Detail untuk memeriksa judul di baris 4, tiga transaksi dan ID teks 000123456789012345672. Gunakan konteks contoh nomor 2 di atas. Hanya tiga transaksi itu yang masuk ke audit. Pratinjau membaca file di browser dan server memeriksa ulang pilihan bernama sheet_name saat menerima multipart.

Gunakan satu tabel dengan judul lengkap sesuai templat di 16 baris pertama. Baris pengantar boleh memuat paling banyak dua isian per baris. Simpan ID pesanan sebagai teks. Pisahkan ringkasan, hapus subtotal dan jangan gabungkan beberapa tabel dalam satu lembar. Batas tetap 200 baris setelah judul, 2 MB per file dan permintaan di bawah 4 MB. CSV berawalan BOM dengan pemisah tab diuji memakai ekstensi .csv. Belum ada verifikasi ekspor asli Shopee atau TikTok Shop Indonesia.

### Pemetaan kolom merchant

`merchant.cjs` membalik urutan kolom CSV dan XLSX sintetis, mengganti tiga
judul, memeriksa saran Indonesia/Inggris dan memilih “Nilai Dagang” secara
manual. Pratinjau tidak membuat batch. Tes memeriksa sumber kolom di
`_ingest.provenance`, ID teks panjang dan hasil hitung independen.

CSV UTF-8 memakai judul di baris pertama. XLSX memakai satu lembar detail
dan aturan judul #46. Semua 16 kolom templat harus tersedia. Nama baku
dipertahankan, saran alias lain harus diperiksa sebelum mengirim. Kolom
tambahan diabaikan. API menerima `column_map` sebagai array JSON berisi
judul asli dalam urutan CANONICAL_HEADERS. Server membaca ulang file dan
memeriksa pilihan serta nilai. Pemetaan tidak mengubah format tanggal,
satuan, kode marketplace atau tanda nominal. Nama kolom saja tidak dapat
membuktikan makna angka. Belum ada verifikasi ekspor asli marketplace Indonesia.

### Pesanan dan pencairan terpisah

Centang mode dua laporan pada toko aktif. Pilih CSV atau satu lembar detail
XLSX per sumber, cocokkan judul dan periksa contoh baris sebelum menyetujui
kedua pemetaan. Masing-masing maksimal 200 transaksi dan 2 MiB. Seluruh
multipart harus di bawah 4 MiB. Mode ini belum diuji dengan ekspor asli
marketplace Indonesia.

- Pesanan memakai ORDER_FIELDS (13 kolom templat selain biaya admin, ongkir
  dan pencairan bersih). Kolom logistik tetap diperlukan meski nilainya
  dapat kosong sesuai templat.
- Pencairan memakai RELEASE_FIELDS (marketplace, ID, SKU, bruto, admin,
  ongkir, bersih, status). Nilai status harus RELEASED. Selisih bruto dihitung
  dari bruto pencairan dikurangi bruto pesanan. Selisih bersih dihitung dari
  dana bersih dilaporkan dikurangi (bruto pencairan − admin − ongkir).
  Kedua selisih berdiri sendiri, tanpa saling menghapus antarpesanan.
  Jika ada selisih, server mengembalikan HTTP 200 berisi reconciliation
  dengan status NEEDS_VERIFICATION dan baris terkait, tanpa membuat batch
  atau menjalankan audit biaya, pajak dan margin. Pratinjau sementara
  hilang saat formulir berubah atau halaman dimuat ulang. Potongan lain
  mungkin menjelaskan selisih. Pertahankan laporan asli.
- Dalam satu unggahan, kedua file harus berasal dari toko dan marketplace
  yang sama. Akses dibatasi ke toko aktif. Asal toko dari file eksternal
  tidak dapat dibuktikan otomatis. Tidak ada pencarian lintas batch.
- ID dan SKU teks harus identik termasuk kapitalisasi dan nol awal. Satu
  baris per ID pada setiap sisi. Pesanan multi-SKU, pencairan bertahap,
  status tertunda dan pasangan tidak lengkap ditolak. Baris
  yang hilang dari kedua file sekaligus tidak dapat dideteksi.
- Form mengirim pair=1, file, column_map, release_file, release_column_map
  dan sheet_name atau release_sheet_name untuk setiap XLSX. Untuk batch tanpa selisih, provenance
  internal menyimpan SHA-256, lembar, judul dan pemetaan setiap file serta
  pasangan nomor baris (XLSX fisik, CSV urutan record tanpa baris kosong,
  judul dihitung sebagai 1). File asli kedua tidak disimpan.

Tes Chromium membalik urutan pencairan XLSX untuk tiga pesanan CSV sintetis
contoh 3. Selisih +Rp1 harus tampil tanpa batch. Pada contoh terpisah tanpa selisih, omzet
Rp310.000, selisih admin Rp6.400 dan retur COD Rp6.003 harus sesuai.
### Keputusan merchant sampai selesai

Dengan konfigurasi HTTPS lokal di atas, jalankan `node --import tsx tests/e2e/merchant.cjs` memakai NODE_PATH dan CHROMIUM_PATH seperti contoh. Harness memakai dua akun sintetis di sesi browser terpisah. Pada contoh 1, Owner mengubah narasi klaim, melewati simulasi pajak dan menyetujui daftar harga. Viewer hanya membaca. Pada contoh 2, Accountant mengunggah XLSX dan Owner toko yang sama membuka URL laporan serta menyelesaikan tinjauan. Contoh 7 mengulang lewat CSV. Contoh 1 memuat ulang tiap langkah, sementara contoh 2 dan 7 menutup panel tanpa memuat ulang secara manual.

Setiap laporan harus mencapai COMPLETED dengan angka yang sama seperti sebelum tinjauan. Periksa hash dan versi draf dalam permintaan, ketersediaan PDF klaim serta CSV harga, penolakan unduh PDF pajak yang dilewati, dan tombol Cek Keaslian Riwayat. Profil pajak sengaja tidak diisi. Tidak ada pengiriman klaim, pelaporan pajak atau perubahan harga di marketplace.
### Toko pertama dan simulasi pajak

Gunakan konfigurasi merchant lokal, Playwright, PostgreSQL sekali pakai dan pdftotext. Jalankan `node --import tsx tests/e2e/first-store.cjs`. Akun terverifikasi tanpa keanggotaan membuat toko melalui UI dan otomatis menjadi Owner. Sesudah unggahan CSV contoh 1, pilih profil contoh di langkah kedua lalu Simpan Perubahan. Tes memeriksa PDF, estimasi simulasi Rp850, omzet kumulatif Rp500.170.000 dan verifikasi riwayat. Tidak ada identitas asli, verifikasi pajak atau pengiriman eksternal. Profil contoh tersimpan pada laporan itu saja. Memilih Lewati tidak menerbitkan PDF pajak.
### Bukti merchant opsional

`merchant.cjs` memasangkan PNG sintetis ke CONTOH-1-2, membuka lampiran dari
workspace, dan membandingkan hasil dengan perhitungan contoh yang sama.
Satu foto JPEG/PNG (maksimal 1 MiB, 16 MP) per laporan, batas multipart tetap
di bawah 4 MiB. Anggota toko yang dapat membuka laporan dapat melihat foto.
Tutupi data pribadi pada gambar sebelum memilihnya. Server menyimpan salinan
JPEG hingga 1200 piksel pada sisi terpanjang tanpa metadata asal bersama
laporan. Lampiran ini untuk pemeriksaan manual, tidak masuk antrean OCR dan
tidak membuktikan kebenaran transaksi.

### TSV, TXT bertab dan tempel tabel

Di toko aktif, pilih file atau centang **Tempel tabel** untuk setiap sumber
secara terpisah. Salin sel beserta judul dari spreadsheet. Gunakan UTF-8
(BOM awal opsional), baris judul pertama, pemisah tab dan tanda kutip ganda
untuk sel berisi tab. Gandakan tanda kutip di dalam sel. Pertahankan ID
sebagai teks, tanggal YYYY-MM-DD dan nominal Rupiah bulat. Jangan sertakan
identitas pribadi. TXT bebas, PDF, MT940 dan ekspor asli marketplace
Indonesia belum didukung atau diverifikasi.

Pratinjau dan server memakai reportTable dengan delimiter tab tetap untuk
.tsv dan .txt. MIME yang diterima untuk keduanya adalah text/plain,
text/tab-separated-values, application/octet-stream atau kosong. Data
biner dengan karakter kontrol, UTF-8 rusak, jumlah kolom tidak konsisten,
judul ganda atau angka wajib kosong ditolak. Maksimal 200 transaksi dan
2 MiB per sumber, seluruh multipart di bawah 4 MiB. Aturan pemetaan,
pencocokan, peran, Origin dan toko aktif tetap berlaku.

Browser mengirim tabel tempel sebagai file tempel.tsv dengan paste=1
(atau release_paste=1 untuk pencairan). Penanda asal file/paste dalam
_ingest.provenance berasal dari klien dan tidak membuktikan keaslian
dokumen. Tes merchant.cjs memeriksa CSV, XLSX, TSV terpetakan, TXT bertab
dan pesanan tempel dengan XLSX pencairan, termasuk selisih +Rp1 tanpa batch.

### Pemeriksaan integrasi demo dan laporan toko

Gunakan database uji loopback terpisah dan build lokal. Untuk jalur juri,
jalankan `node tests/e2e/jury.cjs` dengan Playwright, CHROMIUM_PATH, QA_CERT
dan QA_KEY lokal. Pastikan pilihan Retur COD sudah aktif sebelum mengunduh
paket XLSX. Nilai yang diharapkan Rp10.801 termasuk Rp6.001 retur COD.
Periksa juga pesan kapasitas pada kedua pintu masuk demo.

Uji regresi API dengan `npm test -- access jury capacity paired payout`.
Saat kuota anonim penuh, unggahan toko oleh Owner dan Accountant tetap
diizinkan sesuai hak akses. Viewer hanya membaca. Foto tidak valid harus
ditolak juga ketika pasangan laporan menghasilkan pratinjau selisih.
Pratinjau tersebut tidak membuat audit. Batas batch anonim tidak menghapus
data atau checkpoint yang sudah ada.
