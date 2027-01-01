# Riwayat toko baca-saja

Draft parsial #17 bergantung pada review #16 dan UI #45. Status isu tetap
BLOCKED. Dari /workspace pilih toko, lalu Riwayat audit toko. Owner,
Accountant dan Viewer dapat membaca. Setiap permintaan daftar atau detail
memerlukan sesi merchant aktif, keanggotaan, toko aktif yang cocok dan
owner_hash toko. Tidak ada jalur demo di riwayat, termasuk untuk cookie demo
kedaluwarsa. ID pada URL bukan otorisasi.

Daftar memuat sepuluh audit per halaman, diurutkan menurut waktu unggah
terbaru dan UUID sebagai pemecah seri. Filter status berlaku juga pada
kursor. Tanggal transaksi adalah rentang minimum–maksimum yang tersimpan.
Tidak ada klaim kelengkapan periode atau perbandingan. Detail menampilkan
ringkasan tersimpan, jenis sumber, versi aturan dari log bila tersedia,
serta versi usulan dan keputusan peninjau. Tidak menghitung ulang, memulai
stream, memverifikasi rantai log, atau memberi akses dokumen dan tindakan.
Pratinjau sementara #53 tidak menjadi riwayat.

## Pekerjaan lanjutan sebelum penerimaan #17

- Tetapkan masa simpan merchant dan demo bersama pemilik kebijakan. Uji
  kedaluwarsa akses demo pada seluruh rute lama secara terpisah.
- Rancang penghapusan terotorisasi per toko dan thread, termasuk data
  turunan, artefak dan checkpoint LangGraph (checkpoint, writes, blobs).
  Uji pengulangan, pemulihan kegagalan parsial dan isolasi toko lain.
  Draft ini tidak menjalankan penghapusan atau penjadwalan retensi.
- Tentukan syarat kesetaraan periode, cakupan sumber dan versi aturan
  sebelum menampilkan tren. Jangan menyimpulkan versi yang hilang.
- Peninjau manusia perlu memeriksa kesesuaian peran, hasil tersimpan dan
  kebijakan retensi. Codex membantu menulis implementasi dan tes sintetis.
