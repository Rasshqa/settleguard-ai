# Log kontribusi AI

## #6 · Rashqa

Astra/Codex mengadaptasi validasi provider lokal, menambahkan metadata korelasi dan menulis delapan tes stub. Semua delapan gagal sebelum patch. Setelah memperbaiki dependensi build browser, 86/86 tes, lint, typecheck dan build lulus. Review manusia belum tercatat.

Astra membatasi informasi prompt dan memeriksa kesesuaian resi Vision. Dua regresi gagal sebelum patch. Review manusia masih menunggu.

## Daftar kontribusi

| Issue | Manusia penanggung jawab | Bantuan AI | Bukti | Review manusia |
|---|---|---|---|---|
| #26 | Rashqa | Astra memperbarui dependensi, menguji checkpoint lintas versi dan memeriksa hasil audit | [Bukti dan batasan](DEPENDENCIES.md) | Belum tercatat |
| #13 | Rashqa | Atas arahan Rashqa untuk melanjutkan lintas peran, Astra memperbarui paket SheetJS, memeriksa aturan dan menjalankan QA browser untuk kandidat freeze. Lihat [hasil, kegagalan awal dan batas pengujian](FREEZE.md). Bukti tersebut mendukung #7 dan #12. Tidak ada klaim bahwa Arsa atau Fagian telah memeriksa atau menyetujui hasil ini. Review manusia masih menunggu. | [Pra-freeze](FREEZE.md) | Belum tercatat |
| #1 | Rashqa | Astra/Codex menginventarisasi baseline, menyusun spesifikasi, issue, panduan dan CI | [Laporan](../../IMPROVEMENT_REPORT.md) | Belum tercatat |
| #2 | Rashqa | Astra/Codex mengadaptasi isolasi sesi lokal, membatasi preset dan menulis tes API | SSR dua sesi. Tes rotasi cookie gagal sebelum patch, lalu 5/5 tes isolasi lulus. Cleanup HITL dibatasi ke ID fixture. | Menunggu review |
| #15 | Rashqa | Codex menyusun migrasi, kontrak retry per sesi, route dan tes PostgreSQL | Tiga regresi direproduksi sebelum patch. Kelima tes awal lulus setelah patch. | Menunggu review |

Astra menambahkan pemeriksaan database sebelum Vitest memuat suite dan uji negatif pada CI. Review manusia masih menunggu.

Rashqa menetapkan pembagian peran dan batas freeze. Kepemilikan tiket tidak membuktikan siapa yang menulis kode. Pekerjaan lokal sebelumnya dibantu AI dan perlu ditinjau sebelum integrasi. Tambahkan satu baris per PR dengan bagian yang ditulis AI, keputusan yang dibuat manusia, tes yang dijalankan dan tautan review setelah tersedia. Bila tanpa AI, catat demikian. Setiap anggota menjelaskan sendiri kontribusinya.

## #5 · Rashqa

Astra mengintegrasikan pekerjaan lokal untuk proposal, transaksi, verifikasi, log dan pemulihan checkpoint beserta penyesuaian drawer. Rashqa mengizinkan integrasi lintas peran agar pengujian dapat berlanjut. Regresi gagal sebelum patch ketika draft masih dapat ditimpa. Setelah patch, 95 tes lulus dengan PostgreSQL lokal, termasuk dua pemanggil bersamaan dan gangguan sebelum serta sesudah commit. Review manusia belum tercatat.

## #38 · Rashqa

Codex membantu mendesain beranda, navigasi, laporan contoh, status perhitungan dan kesiapan tombol tinjauan. Maskot dibuat dengan OpenAI ImageGen, lalu dikonversi ke WebP. Instruksi manusia meminta perbaikan UI dan pemeriksaan desktop serta ponsel dilakukan otomatis melalui Chromium. [Bukti uji dengan data sintetis](qa/demo-ui/README.md). Review dan penjelasan mandiri oleh manusia masih menunggu.

## #9 · Rashqa

Astra menambahkan kontrak SSE, pembatasan payload, reconnect console dan tes event dengan PostgreSQL lokal. Tes gagal saat ID proses belum ada, lalu 96/96 tes lulus setelah perubahan. Review manusia belum tercatat.

## #16 · Rashqa

Codex membantu menyusun ADR 0006, migrasi, API identitas dan keanggotaan, pemeriksaan akses di server dan tes regresi. Tes persiapan upload menemukan cookie demo ikut terbit untuk merchant. Setelah perbaikan, 7/7 tes akses dan 131/131 tes repo lulus dengan PostgreSQL lokal. Uji HTTP build lokal mencakup verifikasi, login, pembuatan toko, upload dan penolakan cookie lama setelah logout. Email dan Google memakai stub. Arsa menyetujui revisi awal pada [PR #36](https://github.com/Rasshqa/settleguard-ai/pull/36).

Rashqa meminta sinkronisasi #16 setelah #39. Codex menggabungkan main ke kandidat PR di worktree terisolasi dan memeriksa hasil integrasi upload. Sebanyak 25/25 tes terarah dan 132/132 tes repo lulus. Uji lokal tambahan mencakup 56 pemeriksaan HTTP dengan dua toko sintetis, tiga peran dan email simulasi. Chromium membuka demo dari beranda 390 px serta pilihan variasi kolom 1280 px sampai keputusan pertama, muat ulang dan unduhan PDF. Penjelasan Rashqa dan pemeriksaan manusia atas hasil integrasi masih menunggu.

### #16 · UI unggah merchant di atas PR #36

Codex Cloud membantu login akun terverifikasi, pemilihan toko, pemeriksaan akses sebelum parsing dan saat transaksi, validasi file serta tes API dan Chromium. Uji PostgreSQL lokal dengan email stub mencakup CSV Owner, XLSX Accountant, Viewer dan perpindahan toko. 133 tes lulus. Review manusia masih diperlukan untuk batas format, asumsi omzet sebelumnya Rp0 dan integrasi dengan #36. Tidak ada deployment atau data produksi.

Pembaruan #45 mengganti asumsi omzet Rp0 dengan input wajib omzet, marketplace dan target margin serta HPP per pesanan. Codex menambahkan unduhan templat dan contoh sintetis CSV/XLSX. Chromium lokal mengunduh dan mengunggah contoh 1, 2 dan 7 melalui formulir merchant. Angka pembanding manual di tests/e2e/README.md cocok hingga WAITING_HITL. Sebanyak 142 tes lulus. Review manusia masih diperlukan.

### #16 · Pemilihan lembar detail di atas #45

Codex Cloud membantu pratinjau lokal, validasi ulang lembar transaksi, contoh Excel sintetis dan tes. Chromium HTTPS lokal memeriksa penolakan Summary dan hasil Detail tiga pesanan dengan ID teks panjang. Build, typecheck dan 146 tes lulus. Masih perlu review manusia. Tidak ada klaim dukungan ekspor asli atau perubahan lingkup #14.
### #16 · Tinjauan merchant setelah unggah (#45)

Codex Cloud membantu menyesuaikan kontrol dengan peran yang dibaca server, memperjelas sumber laporan, keputusan dan status verifikasi, serta menguji dua akun sintetis melalui HTTPS lokal. Owner menyelesaikan tiga laporan termasuk unggahan Accountant. Viewer dan Accountant membaca hasil tanpa akses keputusan. Verifikasi lokal mencakup hash, versi, Origin, isolasi toko, dokumen dan rantai audit. Semua skenario merchant melewati pajak karena profil belum lengkap. Masih memerlukan review manusia dan integrasi terpisah dengan #46.
### #16 · Toko pertama dan profil simulasi

Codex Cloud menghubungkan formulir toko pertama ke API toko yang sudah ada dan membatasi profil langkah pajak unggahan merchant ke contoh fiktif. Chromium HTTPS lokal memeriksa akun baru tanpa toko sampai keputusan selesai, PDF simulasi dan verifikasi audit. Review manusia diperlukan sebelum integrasi. Tidak menggunakan identitas nyata.
### #16 · Akses awal merchant dari #45

Codex Cloud membantu alur masuk Google PKCE, pendaftaran email dengan kode sekali pakai dan pemeriksaan konfigurasi server. Uji HTTPS lokal tanpa akun seed memakai stub pengiriman email serta token Google bertanda tangan lokal. Typecheck, build dan 143 tes lulus. Belum ada uji pengiriman email atau OAuth live. Review manusia tetap diperlukan.

### Integrasi laporan merchant, rekonsiliasi dan demo juri

Codex Cloud menyiapkan resolusi lokal antara `merchant-report-ui` (85c37b1)
dan `merchant-pair` (cba1377), memulihkan jalur foto dan entri log yang
hilang, serta memeriksa kontrol Owner, isolasi sesi dan batas batch tamu.
Resolusi 83ac584 diuji dengan PostgreSQL lokal, data sintetis, provider
stub dan Chromium. Typecheck, build dan 167 tes lulus. Uji lintas sesi
menggunakan harness QA lokal terpisah. Tidak ada pengujian data nyata.
Review manusia atas otorisasi, retensi dan resolusi konflik masih diperlukan.
