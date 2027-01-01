# Pemeriksaan demo publik · #38

Bandingkan [beranda sebelumnya](sebelum.webp) dengan [beranda baru](beranda.webp) dan [versi ponsel](ponsel.webp). Baseline memakai main sesudah #35. Gambar hanya memuat simulasi, tanpa ID sesi, isi cookie, data pemilik toko, dan data pembeli asli.

## Langkah reproduksi

Gunakan PostgreSQL khusus pengujian di loopback sesuai [CONTRIBUTING](../../../../CONTRIBUTING.md). Kosongkan kunci provider eksternal, gunakan salt sementara dan data sintetis. Jalankan `npm run db:migrate`, `npm run build` dan `npm start -- -H 127.0.0.1 -p 31588`.

| Pengujian Chromium | Hasil yang diamati |
|---|---|
| Buka / pada lebar 320, 360, 375, 390, 430, 680, 768, 1024, 1280 dan 1440 px | Lebar dokumen mengikuti viewport. Ilustrasi dan tombol demo tampil saat gerak dikurangi. |
| Gunakan Tab, Enter, Escape dan tautan menu | Fokus kembali ke pemicu setelah Escape. Semua tujuan navigasi utama ada dan FAQ dapat dibuka dari keyboard. |
| Coba pratinjau tiga langkah, geser contoh temuan dan ubah catatan simulasi | Langkah terpilih dan status verifikasi berubah. Kartu terakhir terlihat di desktop. Mode gerak terbatas memakai tampilan statis. |
| Simulasikan 429 saat membuka contoh, lalu coba lagi | Pesan kesalahan terlihat, tombol aktif kembali dan percobaan selanjutnya berhasil. |
| [Pilih laporan](ruang-kerja.webp) pada demo publik | Laporan standar memuat 25 pesanan dan variasi kolom memuat 12. Form impor lokal disembunyikan. |
| Periksa [status awal](proses.webp) dan hasil akhir di [desktop](hasil.webp) serta [ponsel](hasil-ponsel.webp) | Selama pemeriksaan, nominal selisih menunggu hasil. Setelah itu ringkasan menampilkan nilai simulasi, indikator progres dan langkah peninjauan aktif. |

Untuk memeriksa tampilan saat menghitung di Chromium, buka Network dan tunda respons SSE selama satu detik. Periksa judul laporan lalu lanjutkan stream. Di panel Network, simulasi balasan 429 satu kali pada upload sebelum mencoba ulang. Uji memakai viewport 390 px untuk navigasi ponsel dan 1280 px untuk kartu terakhir.

## Peninjauan dan pemulihan

Jalankan aplikasi di alamat loopback yang disebut di atas dengan `npm run dev`, lalu jalankan `tests/e2e/freeze.cjs` mengikuti [petunjuk lokal](../../../../tests/e2e/README.md) dengan Chromium, Playwright dan database terpisah. Di server pengembangan, muat ulang halaman hasil lalu tekan Enter pada tombol tinjauan. Tombol menampilkan status persiapan sampai panel siap menerima input.

| Skenario sintetis | Lebar | Keputusan sesuai urutan | Selisih ongkir |
|---|---:|---|---:|
| Kolom berbeda | 1280 | Setuju, setuju, setuju | Rp0 |
| Bukti kirim | 1280 | Setuju, setuju, setuju | Rp81.000 |
| Pemulihan setelah muat ulang | 390 | Edit, tolak, setuju | Rp81.000 |

Ketiga skenario memeriksa keputusan tersimpan, izin unduh, rantai audit dan status akhir. Pada build produksi di HTTP loopback, Chromium mengirim cookie sesi Secure melalui halaman, sedangkan klien API Playwright terpisah mengembalikan 404. Pembacaan API dengan cookie browser dari konteks yang sama lulus. Pada server pengembangan, runner asli menemukan tombol yang tampak aktif sebelum halaman siap. Setelah perbaikan, ketiga skenario lulus di server pengembangan dengan runner asli.

Pemeriksaan memakai Chromium desktop dan emulasi layar ponsel, fallback layanan eksternal dan data sintetis. Perangkat fisik, browser lain, layanan langsung serta review manusia masih menunggu.
