# Log kontribusi AI

| Issue | Manusia penanggung jawab | Bantuan AI | Bukti | Review manusia |
|---|---|---|---|---|
| #1 | Rashqa | Astra/Codex menginventarisasi baseline, menyusun spesifikasi, issue, panduan dan CI | [Laporan](../../IMPROVEMENT_REPORT.md) | Belum tercatat |
| #3 | Arsa | Antigravity (Gemini) menandai komentar `ASSUMPTION (#3)` tanpa mengubah rumus dan menambahkan matriks batas independen (108 tes) di `tests/audit-rules.test.ts` | `npm test -- audit-rules` (108/108), `typecheck`, `lint` | Menunggu tinjauan manusia |

Astra menambahkan pemeriksaan database sebelum Vitest memuat suite dan uji negatif pada CI. Review manusia masih menunggu.

Rashqa menetapkan pembagian peran dan batas freeze. Kepemilikan tiket tidak membuktikan siapa yang menulis kode. Pekerjaan lokal sebelumnya dibantu AI dan perlu ditinjau sebelum integrasi. Tambahkan satu baris per PR dengan bagian yang ditulis AI, keputusan yang dibuat manusia, tes yang dijalankan dan tautan review setelah tersedia. Bila tanpa AI, catat demikian. Setiap anggota menjelaskan sendiri kontribusinya.
