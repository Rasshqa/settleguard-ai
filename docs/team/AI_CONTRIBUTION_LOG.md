# Log kontribusi AI

| Issue | Manusia penanggung jawab | Bantuan AI | Bukti | Review manusia |
|---|---|---|---|---|
| #1 | Rashqa | Astra/Codex menginventarisasi baseline, menyusun spesifikasi, issue, panduan dan CI | [Laporan](../../IMPROVEMENT_REPORT.md) | Belum tercatat |
| #2 | Rashqa | Astra/Codex mengadaptasi isolasi sesi lokal, membatasi preset dan menulis tes API | SSR dua sesi. Tes rotasi cookie gagal sebelum patch, lalu 5/5 tes isolasi lulus. Cleanup HITL dibatasi ke ID fixture. | Menunggu review |

Rashqa menetapkan pembagian peran dan batas freeze. Kepemilikan tiket tidak membuktikan siapa yang menulis kode. Pekerjaan lokal sebelumnya dibantu AI dan perlu ditinjau sebelum integrasi. Tambahkan satu baris per PR dengan bagian yang ditulis AI, keputusan yang dibuat manusia, tes yang dijalankan dan tautan review setelah tersedia. Bila tanpa AI, catat demikian. Setiap anggota menjelaskan sendiri kontribusinya.

## #5 · Rashqa

Astra mengintegrasikan pekerjaan lokal untuk proposal, transaksi, verifikasi, log dan pemulihan checkpoint beserta penyesuaian drawer. Rashqa mengizinkan integrasi lintas peran agar pengujian dapat berlanjut. Regresi gagal sebelum patch ketika draft masih dapat ditimpa. Setelah patch, 95 tes lulus dengan PostgreSQL lokal, termasuk dua pemanggil bersamaan dan gangguan sebelum serta sesudah commit. Review manusia belum tercatat.

## #9 · Rashqa

Astra menambahkan kontrak SSE, pembatasan payload, reconnect console dan tes event dengan PostgreSQL lokal. Tes gagal saat ID proses belum ada, lalu 96/96 tes lulus setelah perubahan. Review manusia belum tercatat.
