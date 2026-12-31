# 0006 · Identitas merchant dan izin per toko

Usulan #16 memperluas [ADR 0004](0004-per-batch-hash-chain-and-no-login-isolation.md). Juri tetap dapat menjalankan demo sintetis tanpa akun. Merchant perlu membuka batch yang sama dari beberapa perangkat dengan kewenangan yang berbeda per toko.

## Keputusan

Server mencari sesi melalui hash token acak dari cookie HttpOnly. Sesi merchant berlaku delapan jam. Cookie produksi memakai Secure, SameSite Strict dan prefiks __Host-. Setiap permintaan membaca kembali keanggotaan toko aktif. Ketika cookie merchant ada, sesi yang kedaluwarsa atau dicabut gagal meskipun browser juga membawa cookie demo. Toko aktif berlaku per sesi, termasuk tab lain pada sesi yang sama.

| Operasi pada toko aktif | Owner | Accountant | Viewer |
|---|---|---|---|
| Baca workspace, state, log, verifikasi log dan dokumen tersedia | Ya | Ya | Ya |
| Siapkan upload dan jalankan audit melalui SSE | Ya | Ya | Tidak |
| Setujui, edit, tolak atau ulangi keputusan HITL | Ya | Tidak | Tidak |
| Beri, ubah atau cabut akses anggota lain | Ya | Tidak | Tidak |

SSE dapat menjalankan pipeline. Server memeriksa izin saat membuka stream. Pergantian peran berlaku pada permintaan berikutnya. Operasi yang sedang berjalan dapat selesai. Upload dan keputusan HITL mengunci sesi dan keanggotaan dalam transaksi yang menyimpan perubahan. Log keputusan merchant mencatat ID aktor.

Setiap batch privat memiliki FK store_id dan owner_hash berbentuk `store:<uuid>`. Constraint PostgreSQL menjaga keduanya konsisten. Batch demo lama tetap memakai hash sesi tanpa store_id. Kunci idempotensi upload merchant mencakup identitas pengirim dan toko. Identitas, nama toko dan peran berasal dari server. ID objek saja tidak memberi akses. Endpoint untuk objek di luar toko mengembalikan 404.

## Kontrak API

POST merchant membutuhkan Origin yang sama persis dengan MERCHANT_ORIGIN. Kirim JSON untuk akun dan pengelolaan toko. Jalur API berikut berada di bawah `/api/v1`.

- `POST /auth` menerima action `register` atau `forgot` dengan email. Keduanya memberi respons generik 202. Kirim token sekali pakai dari kotak masuk melalui `verify` atau `reset` bersama password baru (15–128 karakter). Reset mencabut seluruh sesi akun.
- `login` menerima email dan password. `GET /auth` membaca identitas sesi. `logout` mencabut sesi ini dan `logout_all` mencabut seluruh sesi akun.
- `POST /auth/google` mengembalikan URL untuk navigasi browser. `GET /auth/google/callback` menukar kode dengan PKCE dan memvalidasi state, tanda tangan, penerbit, audience, waktu, nonce, sub dan email terverifikasi Gmail atau Workspace. Identitas Google dan akun sandi dengan email sama memerlukan penyelesaian manual. Server menolak penautan otomatis.
- `GET /stores` menampilkan daftar keanggotaan dan active_store_id. `POST /stores` menerima `create` dengan name atau `select` dengan store_id. Pembuat menjadi Owner. Untuk toko aktif, `grant` membutuhkan store_id, email anggota terverifikasi dan role. `revoke` membutuhkan store_id dan email, lalu menghapus pilihan toko itu pada sesi anggota.
- `POST /audits/upload/session` menyiapkan sesi demo atau memeriksa izin persiapan merchant. Upload, stream, state, workspace, audit log, verifikasi, dokumen dan HITL memakai lingkup yang sama. Batas data sintetis publik tetap berlaku.

## Operasi dan verifikasi

Terapkan `npm run db:migrate` pada PostgreSQL lokal khusus tes. MERCHANT_ORIGIN kosong menonaktifkan akses merchant. Untuk pengembangan gunakan origin localhost beserta port. Produksi mensyaratkan HTTPS. Proxy tepercaya harus menimpa header IP untuk pembatasan permintaan.

Adapter email menerima POST HTTPS ke MERCHANT_MAIL_URL dengan Bearer MERCHANT_MAIL_KEY dan JSON berisi email, purpose (verify/reset), token dan expires_in_seconds (900). Hindari pencatatan token. Google memakai MERCHANT_GOOGLE_ID dan MERCHANT_GOOGLE_SECRET dengan callback pada origin yang sama. Simpan nilai konfigurasi di server.

Jalankan `npm test -- tests/access.test.ts` dengan DATABASE_URL lokal khusus tes. Fixture mencakup dua toko, perubahan peran pada sesi aktif, pencabutan, demo, pemulihan serentak dan stub Google bertanda tangan. Integrasi penyedia langsung serta UI login menunggu verifikasi terpisah. Untuk menonaktifkan akses, kosongkan MERCHANT_ORIGIN dan mulai ulang layanan. Pertahankan tabel serta constraint agar batch privat tetap terisolasi.
