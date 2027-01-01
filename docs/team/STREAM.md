# Kontrak progres audit

GET /api/v1/audits/{threadId}/stream memverifikasi sesi browser. Setiap frame SSE memakai type, run_id (ID thread yang stabil pada reconnect), timestamp ISO, stage (node atau audit), status, message dan metadata terbatas. Draf dan informasi toko dibaca melalui state dengan otorisasi terpisah.

| status | Makna dan tindakan klien |
|---|---|
| PROCESSING | Proses berjalan |
| RETRYING | Verifier meminta perbaikan |
| WAITING_LOCK | Koneksi lain sedang menjalankan thread. Frame waiting tidak berarti selesai. EventSource mencoba kembali paling banyak lima kali, lalu menawarkan sambung manual |
| WAITING_HITL | Periksa gate aktif dari state. Frame done menutup koneksi ini |
| COMPLETED | Keputusan terakhir tersimpan |
| FAILED | Tampilkan kesalahan dan sediakan cara mencoba kembali |

Gunakan npm test -- events.test untuk memeriksa lock, fallback dan pemulihan pada ketiga gate. Jalankan dengan database lokal khusus tes. Waktu frame berasal dari server.
