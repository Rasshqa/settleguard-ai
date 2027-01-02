# Akses merchant dari /workspace

Gunakan database yang telah dimigrasi. Semua variabel berikut hanya di server.

- Dasar — DATABASE_URL, RATE_LIMIT_SALT, MERCHANT_ORIGIN. Gunakan origin HTTPS produksi yang tepat tanpa jalur atau garis miring penutup. Proxy tepercaya harus menimpa header IP.
- Google — MERCHANT_GOOGLE_ID, MERCHANT_GOOGLE_SECRET. Daftarkan callback /api/v1/auth/google/callback pada origin yang sama. Browser kembali ke /workspace. Jangan mencatat kode OAuth atau query callback.
- Email — MERCHANT_MAIL_URL, MERCHANT_MAIL_KEY. Hanya gunakan adapter pengiriman tepercaya yang memenuhi [kontrak ADR 0006](adr/0006-merchant-store-access.md) melalui HTTPS tanpa kredensial, query atau fragmen pada URL. Adapter harus mengirim kode verifikasi ke pemilik kotak masuk dan tidak mencatat token. Dukungan konfigurasi tidak membuktikan email telah terkirim.

Sediakan minimal satu metode untuk pengguna baru. Jika konfigurasi metode tidak lengkap, tombol dan akses masuk lewat metode tersebut dinonaktifkan. Menonaktifkan metode tidak membatalkan sesi yang sudah diterbitkan. Demo preset tetap terpisah dan tidak memberikan keanggotaan toko.

Untuk email, pilih Daftar dengan email, kirim kode, masukkan kode 64 karakter yang diterima dan tentukan kata sandi minimal 15 karakter. Kode berlaku 15 menit dan sekali pakai. Setelah verifikasi, masuk menggunakan email dan kata sandi. Untuk Google, pilih Daftar atau masuk dengan Google. Akun dengan alamat sama tidak ditautkan otomatis. Pengguna tanpa keanggotaan memerlukan #48 untuk membuat toko pertama. Akun yang ingin bergabung dengan toko lain tetap memerlukan undangan pemilik.

## Uji lokal

Gunakan build produksi lokal, Chromium dan Playwright seperti di [panduan QA](../tests/e2e/README.md), serta DATABASE_URL PostgreSQL loopback sekali pakai berakhiran _test. Arahkan QA_CERT dan QA_KEY ke berkas sertifikat dan kunci HTTPS lokal sementara. Jalankan `node tests/e2e/entry.cjs`. Harness memulai server loopback di port 31601, memakai stub email dan token Google bertanda tangan lokal, lalu membersihkan akun sintetis. QA_FIRST_STORE hanya untuk pengujian bersama #48. Pengujian merchant lama yang menjalankan server sendiri membutuhkan konfigurasi adapter email uji terisolasi untuk login. Jangan gunakan provider live atau akun nyata.
