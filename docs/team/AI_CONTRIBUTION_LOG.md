# Log kontribusi AI

## #6 · Rashqa

Astra/Codex mengadaptasi validasi provider lokal, menambahkan metadata korelasi dan menulis delapan tes stub. Semua delapan gagal sebelum patch. Setelah memperbaiki dependensi build browser, 86/86 tes, lint, typecheck dan build lulus. Review manusia belum tercatat.

Astra membatasi informasi prompt dan memeriksa kesesuaian resi Vision. Dua regresi gagal sebelum patch. Review manusia masih menunggu.

## Daftar kontribusi

| Issue | Manusia penanggung jawab | Bantuan AI | Bukti | Review manusia |
|---|---|---|---|---|
| #13 | Rashqa | Rashqa meminta diagnostik upload untuk freeze. Codex menulis klasifikasi error, ID korelasi dan tes route. | 11 tes gagal sebelum patch. 136/136 tes lulus setelahnya. HTTP lokal dengan kolom hilang menghasilkan 500 dan SQLSTATE 42703 di log. Setelah pemulihan, upload 201, retry 200 dan batas 429 teruji. | Menunggu penjelasan dan review manusia |
| #26 | Rashqa | Astra memperbarui dependensi, menguji checkpoint lintas versi dan memeriksa hasil audit | [Bukti dan batasan](DEPENDENCIES.md) | Belum tercatat |
| #13 | Rashqa | Atas arahan Rashqa untuk melanjutkan lintas peran, Astra memperbarui paket SheetJS, memeriksa aturan dan menjalankan QA browser untuk kandidat freeze. Lihat [hasil, kegagalan awal dan batas pengujian](FREEZE.md). Bukti tersebut mendukung #7 dan #12. Tidak ada klaim bahwa Arsa atau Fagian telah memeriksa atau menyetujui hasil ini. Review manusia masih menunggu. | [Pra-freeze](FREEZE.md) | Belum tercatat |
| #13 | Rashqa | Rashqa meminta pemeriksaan baca-saja setelah insiden upload. Codex menyusun kontrak skema, CLI, langkah Verify, tes regresi dan panduan operator. | [Uji lokal](DB_PREFLIGHT.md#reproduksi-lokal) dengan 17 batch sintetis. Preflight keluar 1 pada skema lama dan 0 setelah migrasi. | Cakupan pemeriksaan dan keputusan rilis menunggu tinjauan manusia. |
| #1 | Rashqa | Astra/Codex menginventarisasi baseline, menyusun spesifikasi, issue, panduan dan CI | [Laporan](../../IMPROVEMENT_REPORT.md) | Belum tercatat |
| #2 | Rashqa | Astra/Codex mengadaptasi isolasi sesi lokal, membatasi preset dan menulis tes API | SSR dua sesi. Tes rotasi cookie gagal sebelum patch, lalu 5/5 tes isolasi lulus. Cleanup HITL dibatasi ke ID fixture. | Menunggu review |
| #13 | Rashqa | Rashqa memprioritaskan freeze. Codex memperbarui runner Chromium agar menekan tombol demo dan memeriksa batch dalam sesi yang sama. Kontrol 429 terdeteksi dan tiga alur sintetis lulus. | [Uji setelah #39](FREEZE.md#uji-ulang-setelah-39) | Menunggu review dan penjelasan manusia |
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
