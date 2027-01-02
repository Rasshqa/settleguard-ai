# Simulasi payout dan kredit bank

Pada toko aktif, Owner atau Accountant dapat membuka **Bandingkan pencairan
marketplace dan kredit bank** dan mengunduh kedua contoh sintetis. Jangan
mengirim mutasi asli, nama, nomor rekening atau identitas pribadi. Ini hanya
templat uji. Aplikasi tidak menghubungi bank atau memverifikasi pemilik
rekening. Payout merupakan transfer marketplace, terpisah dari settlement
per pesanan.

POST /api/v1/payout-preview memakai sesi merchant, Origin yang sesuai,
X-Store-Id toko aktif dan dua file multipart bernama payout dan bank.
CSV, TSV atau TXT bertab UTF-8 dengan maksimal 200 record dan 2 MiB per
file. Total multipart harus di bawah 4 MiB. Pemetaan berdasarkan nama
persis kelima kolom, urutan bebas. Jangan menambahkan kolom lain.

| Kolom | Kontrak contoh |
|---|---|
| reference | PAY- dan 1–48 huruf ASCII, digit, garis bawah atau tanda hubung. Kapitalisasi dan nol awal harus identik. |
| date | YYYY-MM-DD, tanggal kalender sama pada kedua sisi |
| amount_idr | Rupiah bulat positif hingga 999999999999 tanpa pemisah |
| type | RELEASED atau PENDING untuk payout, CREDIT atau DEBIT untuk bank |
| transfer | SINGLE atau GROUPED |

Hanya pasangan RELEASED dan CREDIT yang unik dan SINGLE dapat dibandingkan.
Penanda GROUPED diberikan oleh pembuat file. Aplikasi tidak dapat mendeteksi
penggabungan yang tidak dinyatakan. Referensi kosong, tidak cocok, berulang,
beda tanggal, debit dan transfer gabungan ditandai per baris tanpa estimasi.
Nominal kosong atau tanggal tidak sah membatalkan pemeriksaan.
Selisih = kredit bank dikurangi payout. Selisih bisa memerlukan verifikasi
tambahan. Tidak ada kesimpulan kerugian, biaya, pajak atau margin.

Contoh PAY-A menghasilkan Rp0 dan PAY-B menghasilkan −Rp1. Hasil hanya
berada pada pratinjau saat ini. Server tidak menulis file, referensi,
nominal, batch atau checkpoint. Pembatasan permintaan merchant tetap
mencatat penghitung dengan hash IP. Tidak ada pemanggilan provider.
