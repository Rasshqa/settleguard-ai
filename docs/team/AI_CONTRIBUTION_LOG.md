# Log kontribusi AI

## #6 · Rashqa

Astra/Codex mengadaptasi validasi provider lokal, menambahkan metadata korelasi dan menulis delapan tes stub. Semua delapan gagal sebelum patch. Setelah memperbaiki dependensi build browser, 86/86 tes, lint, typecheck dan build lulus. Review manusia belum tercatat.

Astra membatasi informasi prompt dan memeriksa kesesuaian resi Vision. Dua regresi gagal sebelum patch. Review manusia masih menunggu.

## Daftar kontribusi

| Issue | Manusia penanggung jawab | Bantuan AI | Bukti | Review manusia |
|---|---|---|---|---|
| #7 | Arsa (pairing dengan Rashqa) | Antigravity (Gemini) meriset sumber resmi Permen UMKM 3/2026 & PMK 37/2025 (Pasal 6, 7, 8, 10 + Siaran Pers DJP SP-23/2026 1 Oktober 2026), memisahkan tanggal berlaku PMK (`2025-07-14`) dari mulai pemungutan marketplace (`2026-10-01`) beserta batas 4 PMSE yang ditunjuk, memisahkan syarat pengecualian/objek/pengurang dasar dan arah kondisi surat pernyataan di `src/lib/rules/rule-metadata.ts` & [RULE_TRACEABILITY](../../docs/regulations/RULE_TRACEABILITY.md), serta memisahkan kelompok tes metadata statis, fixture deklaratif, dan perhitungan nyata di `tests/rule-traceability.test.ts` tanpa mengubah rumus | `npm test -- rule-traceability` (8/8 lulus), `npm run lint` (0 error), `git diff --check` (0); `typecheck` lokal gagal hanya di `tests/runtime-checkpoint.test.ts` (`node_modules` lokal belum `npm ci`) — tunggu hasil CI penuh | Menunggu tinjauan manusia |
| #26 | Rashqa | Astra memperbarui dependensi, menguji checkpoint lintas versi dan memeriksa hasil audit | [Bukti dan batasan](DEPENDENCIES.md) | Belum tercatat |
| #13 | Rashqa | Atas arahan Rashqa untuk melanjutkan lintas peran, Astra memperbarui paket SheetJS, memeriksa aturan dan menjalankan QA browser untuk kandidat freeze. Lihat [hasil, kegagalan awal dan batas pengujian](FREEZE.md). Bukti tersebut mendukung #7 dan #12. Tidak ada klaim bahwa Arsa atau Fagian telah memeriksa atau menyetujui hasil ini. Review manusia masih menunggu. | [Pra-freeze](FREEZE.md) | Belum tercatat |
| #1 | Rashqa | Astra/Codex menginventarisasi baseline, menyusun spesifikasi, issue, panduan dan CI | [Laporan](../../IMPROVEMENT_REPORT.md) | Belum tercatat |
| #2 | Rashqa | Astra/Codex mengadaptasi isolasi sesi lokal, membatasi preset dan menulis tes API | SSR dua sesi. Tes rotasi cookie gagal sebelum patch, lalu 5/5 tes isolasi lulus. Cleanup HITL dibatasi ke ID fixture. | Menunggu review |
| #15 | Rashqa | Codex menyusun migrasi, kontrak retry per sesi, route dan tes PostgreSQL | Tiga regresi direproduksi sebelum patch. Kelima tes awal lulus setelah patch. | Menunggu review |

Astra menambahkan pemeriksaan database sebelum Vitest memuat suite dan uji negatif pada CI. Review manusia masih menunggu.

Rashqa menetapkan pembagian peran dan batas freeze. Kepemilikan tiket tidak membuktikan siapa yang menulis kode. Pekerjaan lokal sebelumnya dibantu AI dan perlu ditinjau sebelum integrasi. Tambahkan satu baris per PR dengan bagian yang ditulis AI, keputusan yang dibuat manusia, tes yang dijalankan dan tautan review setelah tersedia. Bila tanpa AI, catat demikian. Setiap anggota menjelaskan sendiri kontribusinya.

## #5 · Rashqa

Astra mengintegrasikan pekerjaan lokal untuk proposal, transaksi, verifikasi, log dan pemulihan checkpoint beserta penyesuaian drawer. Rashqa mengizinkan integrasi lintas peran agar pengujian dapat berlanjut. Regresi gagal sebelum patch ketika draft masih dapat ditimpa. Setelah patch, 95 tes lulus dengan PostgreSQL lokal, termasuk dua pemanggil bersamaan dan gangguan sebelum serta sesudah commit. Review manusia belum tercatat.

## #9 · Rashqa

Astra menambahkan kontrak SSE, pembatasan payload, reconnect console dan tes event dengan PostgreSQL lokal. Tes gagal saat ID proses belum ada, lalu 96/96 tes lulus setelah perubahan. Review manusia belum tercatat.
