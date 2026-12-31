# Pemeriksaan aturan untuk freeze · #7 dan #13

Ruang lingkup aplikasi adalah simulasi data sintetis. Hasil perhitungan belum membuktikan hak pengembalian, kewajiban pajak, atau penerimaan klaim. Tidak ada perubahan rumus pada pemeriksaan ini.

## Biaya layanan

[Register Permen UMKM 3 Tahun 2026](https://peraturan.go.id/id/perukm-no-3-tahun-2026) mencatat pengundangan 17 Juni 2026. [Teks resmi Pasal 15–17, 22 dan 23](https://peraturan.go.id/files/perukm-no-3-tahun-2026.pdf) memberi masa enam bulan sejak pengundangan untuk ketentuan insentif tersebut. Jangan memakai ketentuan itu untuk transaksi sebelum berlakunya.

Pasal 15 mengatur potongan minimal 50% oleh PPMSE non-UMKM untuk UMK yang terverifikasi hanya menjual produk dalam negeri. Ada pengecualian pangan olahan siap saji dan produk elektronik yang diproduksi industri besar dalam negeri. Periksa permohonan melalui SAPA UMKM, verifikasi dan kemungkinan penolakan atau penghentian sebelum menyimpulkan kelayakan.

Angka Shopee 800 → 400 bps dan TikTok Shop 650 → 325 bps adalah parameter demo. Dokumen ini belum mengonfirmasi kontrak toko, tarif menurut kategori, periode transaksi atau biaya mana yang dapat dipotong. Potongan atas biaya layanan juga perlu dibedakan dari persentase nilai penjualan. Tanpa bukti yang cukup, perlakukan hasil sebagai potensi untuk ditinjau.

## Pajak

[Abstrak resmi PMK 37 Tahun 2025](https://www.jdih.kemenkeu.go.id/api/download/03b5aa58-a359-44cc-b883-af9a634caced/37%20Tahun%202025.pdf) mencatat pengundangan dan berlakunya pada 14 Juli 2025. [Pasal 6–8](https://www.jdih.kemenkeu.go.id/api/download/ca01c2bc-8e46-4509-a7a5-a5ca13f84599/2025pmkeuangan037.pdf#page=7) mengatur antara lain pernyataan dan dasar pemungutan. Pungutan 0,5% menggunakan peredaran bruto di dokumen tagihan, di luar PPN dan PPnBM. Verifikasi penunjukan pemungut, status orang pribadi, pernyataan terkait batas Rp500 juta, periode dan pengecualian.

Fungsi evaluateTaxThresholdRadar menghitung 50 bps atas kelebihan omzet kumulatif dan membulatkan ke bawah. Peringatan Rp400 juta adalah keputusan aplikasi. Simulasi ini tidak menghitung pemungutan per tagihan. Jangan menjumlahkan estimasi lintas batch karena omzet sebelumnya dapat terhitung kembali. Sebelum pemakaian riil, tinjau dengan ahli pajak dan cocokkan bukti pemungutan.

## Retur, ongkir dan harga

Asumsi retur COD tanpa biaya belum terbukti untuk semua kontrak. Pastikan bukti retur final, rincian ongkir dan program subsidi. Tarif lokal, resi tanpa bukti cocok dan HPP perkiraan tidak membuktikan kerugian. Ambang margin 1.500 bps dan pembulatan rekomendasi ke atas Rp500 adalah kebijakan simulasi.

## Keputusan

Fixture di tests/fixtures/rules mengunci perilaku simulasi. Kontrak seller, pembaruan aturan, dan penerapan per transaksi tetap memerlukan review manusia. Tahan rilis untuk data merchant dan klaim resmi.
