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

## Uji penghapusan satu audit terminal

Status #17 tetap BLOCKED pada #16. [Spesifikasi tim](team/SPEC.md) butir
5 meminta kontrol penghapusan untuk Owner. [Kebijakan privasi](../src/app/privacy/page.tsx)
bagian 4 mengarahkan permintaan melalui tim legal. [ADR 0006](adr/0006-merchant-store-access.md)
belum menetapkan izin untuk menghapus permanen. FK batch juga menghapus
seluruh rantai audit dan keputusan. Belum ada keputusan apakah bukti
penghapusan terpisah diperlukan, apa yang boleh dipertahankan, dan bagaimana
menangani penggunaan ulang kunci unggah setelah batch hilang.

Oleh karena itu, helper hanya ada di [tes](../tests/history-delete.test.ts).
Tidak ada endpoint, UI, cron, perubahan masa simpan atau kebijakan.
Jalankan hanya dengan PostgreSQL lokal sekali pakai berakhiran _test yang
sudah dimigrasi melalui npm run db:migrate. Gunakan
`npm test -- tests/history-delete.test.ts`.

Kontrak kandidat yang diuji:

- Origin persis, sesi aktif dan keanggotaan Owner dikunci di transaksi.
  Konfirmasi HAPUS diikuti UUID batch. ID thread dibaca dari batch.
- Hanya COMPLETED atau FAILED. Kunci baris dan advisory lock yang sama
  dengan graph mencegah tabrakan dengan SSE dan rekonsiliasi keputusan.
  Status lain, graph sibuk atau relasi silang yang tidak konsisten ditolak.
- Satu transaksi menghapus writes, blobs dan checkpoints semua namespace
  thread terkait serta batch dan turunan FK. PostgresSaver.deleteThread
  membuka transaksi sendiri sehingga tidak dapat menjamin rollback bersama.
  Uji memakai skema checkpoint v5. Periksa ulang skema saat upgrade.
- Percobaan ulang tidak mengubah keadaan. ID hilang dan lintas toko sama-sama
  menghasilkan 404. Checkpoint yatim tanpa batch tidak disentuh karena
  kepemilikannya tidak terbukti. Sesudah penghapusan, verifikasi log
  melaporkan batch tidak ditemukan. Rollback mempertahankan rantai valid.
- Bukti ini terbatas pada database aktif dan penulis yang memakai lock
  tersebut. Cadangan, salinan eksternal, dokumen yang sudah diunduh dan
  pembersihan yatim memerlukan keputusan operasional tersendiri.

## Catatan review integrasi terpisah

QA lokal #45–54 pada b1d441d (tidak dipublikasikan) lulus 154 tes dan dua
alur Chromium sintetis. Saat menggabungkan #50 dan #53, jalur selisih
NEEDS_VERIFICATION kembali sebelum validasi foto opsional. Foto tidak
disimpan pada jalur ini. Sepakati apakah harus menolak foto invalid atau
menandainya tidak diproses, lalu tambahkan regresi gabungan. Bukti QA
gabungan tersebut terpisah dari pengujian draft ini yang berbasis #54.
