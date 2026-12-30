# Log kontribusi AI

| Issue | Manusia penanggung jawab | Bantuan AI | Bukti | Review manusia |
|---|---|---|---|---|
| #1 | Rashqa | Astra/Codex menginventarisasi baseline, menyusun spesifikasi, issue, panduan dan CI | [Laporan](../../IMPROVEMENT_REPORT.md) | Belum tercatat |
| #2 | Rashqa | Astra/Codex mengadaptasi isolasi sesi lokal, membatasi preset dan menulis tes API | SSR dua sesi. Tes rotasi cookie gagal sebelum patch, lalu 5/5 tes isolasi lulus. Cleanup HITL dibatasi ke ID fixture. | Menunggu review |

Astra menambahkan pemeriksaan database sebelum Vitest memuat suite dan uji negatif pada CI. Review manusia masih menunggu.

Rashqa menetapkan pembagian peran dan batas freeze. Kepemilikan tiket tidak membuktikan siapa yang menulis kode. Pekerjaan lokal sebelumnya dibantu AI dan perlu ditinjau sebelum integrasi. Tambahkan satu baris per PR dengan bagian yang ditulis AI, keputusan yang dibuat manusia, tes yang dijalankan dan tautan review setelah tersedia. Bila tanpa AI, catat demikian. Setiap anggota menjelaskan sendiri kontribusinya.
