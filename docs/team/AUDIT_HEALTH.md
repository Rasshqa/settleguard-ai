# Pemeriksaan audit sebelum freeze · #64

Khusus operator yang berwenang membaca agregat seluruh toko. Jalankan dari
checkout tepercaya pada SHA yang akan diperiksa. Cocokkan SHA dengan catatan
rilis dan target database secara terpisah. Gunakan akun PostgreSQL baca-saja
dengan visibilitas yang sesuai. Pasok DATABASE_URL lewat pengelola rahasia.
Jangan menyalin URL, hasil per toko, atau log mentah ke tiket publik.

```sh
git rev-parse HEAD
node --import tsx scripts/audit-health.ts
```

Perintah ini membaca status dan peristiwa yang sudah tersimpan. Tidak ada
permintaan ke aplikasi atau provider, audit baru, endpoint publik, penjadwalan,
atau notifikasi. Transaksi READ ONLY diakhiri dengan ROLLBACK. Batas waktu
pernyataan SQL 3 detik. Pencarian batch terbaru mungkin tetap memindai tabel
besar. Jangan menjalankan ulang terus-menerus saat timeout.

## Membaca hasil

- Kode keluar 0 berarti pembacaan berhasil. Catat waktu UTC, SHA, dan JSON
  secara internal. Sampel berisi maksimal 200 batch terbaru yang dibuat dalam
  satu jam terakhir, termasuk demo. Jika truncated bernilai true, angka tidak
  mewakili seluruh jam. Sampel kosong tidak memberi bukti stabilitas.
- completed dan failed adalah status terminal. waiting_hitl menunggu keputusan.
  processing sendiri tidak membuktikan proses macet. Periksa unknown_status
  dan bandingkan failed dengan sampel sebelumnya pada beban sebanding.
- max_to_verification_ms mengukur waktu dari pembuatan batch hingga event
  NEURO_SYMBOLIC_VERIFIED pertama dengan waktu valid, termasuk jeda sebelum
  stream dimulai. Nilai null berarti tidak ada pengukuran valid. Ini bukan
  durasi provider, waktu sampai keputusan akhir, atau metrik SSE.
- batches_with_verifier_retry menghitung batch unik yang pernah mengulang
  verifikasi. Untuk draf non-juri, bandingkan fallback_verified terhadap
  jumlah gemini_verified dan fallback_verified bila penyebut positif.
  jury_verified dipisahkan karena #60 memakai simulasi deterministik.
  unknown_source mencakup sumber asing atau event verifikasi ganda.
  no_verification berarti tidak ada event tersebut. Ketiadaan event,
  fallback, atau retry tidak membuktikan gangguan provider. Konfigurasi
  tanpa kunci dan penolakan draf juga bisa menghasilkan fallback.

## Tindakan operator

1. AUDIT_HEALTH_INVALID_TARGET berarti konfigurasi tidak lengkap atau salah
   format. AUDIT_HEALTH_UNAVAILABLE berarti pembacaan gagal. Tahan kesimpulan,
   cek target, izin, konektivitas, beban dan skema. Gunakan db:preflight
   dari #41 jika tersedia di rilis. Jangan menjalankan migrasi sebagai probe.
2. Jika kegagalan atau fallback meningkat, bandingkan dua jendela terpisah
   dan perubahan konfigurasi terakhir. Cek kategori aman dan ID korelasi
   upload #42 di log internal. Gunakan alur pemulihan #44 untuk gangguan
   stream. Jangan menebak penyebab dari hitungan agregat atau memutar ulang
   data merchant. Eskalasikan satu insiden untuk pola yang sama.
3. Bila regresi terkonfirmasi, tahan rollout dan minta pemilik rilis meninjau
   rollback aplikasi ke SHA terakhir yang kompatibel dengan skema. Jangan
   membatalkan migrasi atau menghapus checkpoint. Verifikasi ulang dengan
   fixture sintetis di database disposable. Untuk menonaktifkan pemeriksaan,
   cukup hentikan pemanggilan CLI.
