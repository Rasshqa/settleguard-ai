# Matriks Keterlacakan Regulasi & Aturan Simulasi (§4.2 · Issue #7)

> **Ruang lingkup:** Dokumen ini melengkapi [docs/rules/REVIEW.md](../rules/REVIEW.md) dengan matriks keterlacakan resmi untuk seluruh 5 aturan deterministik di `src/lib/rules/audit-rules.ts`.
> **Batas hukum:** SettleGuard AI saat ini berjalan dalam mode **simulasi data sintetis**. Tidak ada hasil perhitungan yang membuktikan hak pengembalian dana, kewajiban pajak final, atau kepastian klaim diterima marketplace. Tidak ada rumus finansial yang diubah pada tiket ini.

---

## Ringkasan Status Verifikasi

| ID Aturan | Versi | Finding Type / Fungsi | Rujukan Utama | Status Verifikasi | Dasar Hukum Terverifikasi? | Mode Aplikasi |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| `RULE_1_ADMIN_DISCOUNT` | `1.0.0-sim` | `ADMIN_DISCOUNT_MISSING` | Permen UMKM No. 3/2026 | `SIMULATED_PARTIAL` | Ya (ketentuan umum) | Simulasi (tarif demo, syarat SAPA UMKM belum dicek) |
| `RULE_2_COD_RETURN` | `1.0.0-sim` | `COD_RETURN_OVERCHARGE` | Kebijakan Retur COD Platform | `SIMULATED_ASSUMPTION` | Tidak (berbeda per platform & alasan retur) | Simulasi (asumsi selalu Rp0) |
| `RULE_3_SHIPPING_FORENSICS` | `1.0.0-sim` | `SHIPPING_DISCREPANCY` | Bukti Timbang Resi & Tarif Kurir | `SIMULATED_ESTIMATE` | N/A (komersial / logistik) | Estimasi (Biteship Sandbox / `local_fallback`) |
| `RULE_4_PMK37_TAX_RADAR` | `1.0.0-sim` | `evaluateTaxThresholdRadar` | PMK No. 37 Tahun 2025 | `VERIFIED_BASE_SIMULATED_LOGIC` | Ya (ambang Rp500 jt & tarif 0,5%) | Simulasi kumulatif (bukan per tagihan PMSE) |
| `RULE_5_MARGIN_EROSION` | `1.0.0-sim` | `MARGIN_EROSION` | Target Margin UMKM (Lantai 15%) | `SIMULATED_POLICY` | N/A (kebijakan toko) | Kebijakan simulasi (rekomendasi advisory) |

---

## Rincian Per Aturan

### 1. `RULE_1_ADMIN_DISCOUNT` — Diskon Biaya Layanan 50% UMK

- **Sumber otoritatif:**
  - Register resmi: [peraturan.go.id — Permen UMKM No. 3 Tahun 2026](https://peraturan.go.id/id/perukm-no-3-tahun-2026)
  - Teks resmi: [PDF Permen UMKM No. 3 Tahun 2026](https://peraturan.go.id/files/perukm-no-3-tahun-2026.pdf)
- **Tanggal penetapan & berlaku:**
  - Ditetapkan: **15 Juni 2026**
  - Diundangkan: **17 Juni 2026** (Pasal 23)
  - Masa transisi **Pasal 22**: Ketentuan Pasal 4, 5, 15, 16, dan 17 mulai berlaku **6 (enam) bulan setelah pengundangan** (17 Desember 2026).
  - *Catatan sumber sekunder:* Sejumlah pemberitaan dan kanal informasi menyebut pembukaan pendaftaran insentif efektif **25 Oktober 2026** beserta rujukan teknis **Kepmen UMKM No. 398 Tahun 2026**. Teks resmi Kepmen tersebut belum diverifikasi langsung di repo ini.
- **Teks/fakta regulasi terverifikasi:**
  - Pasal 15 ayat (1): Penyelenggara PMSE (PPMSE) non-UMK wajib memberikan potongan biaya layanan **paling sedikit 50%** kepada pelaku **Usaha Mikro dan Kecil (UMK)** terverifikasi yang **hanya menjual produk dalam negeri**.
  - Mekanisme **tidak otomatis**: pelaku usaha wajib mendaftar dan lolos verifikasi melalui aplikasi **SAPA UMKM** (NIK, NIB, KBLI, ID Merchant) dan tetap berpotensi ditolak atau dihentikan.
  - **Pengecualian:** Pangan olahan siap saji dan produk elektronik produksi industri besar dalam negeri (lihat [docs/rules/REVIEW.md](../rules/REVIEW.md)).
  - **Cakupan biaya:** Potongan berlaku untuk biaya layanan/admin/komisi/aplikasi dasar toko — **tidak** otomatis mencakup iklan, promosi mandiri, pengemasan, produksi, atau pengiriman.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `SHOPEE_BASE_ADMIN_BPS = 800` → `SHOPEE_DISCOUNTED_ADMIN_BPS = 400` dan `TIKTOK_BASE_ADMIN_BPS = 650` → `TIKTOK_DISCOUNTED_ADMIN_BPS = 325` adalah **parameter demo**, bukan tarif kontrak toko aktual.
  - Pada praktik 2025–2026, tarif komisi penjual Shopee/TikTok Shop Indonesia bervariasi per kategori produk, jenis toko (Non-Star/Star/Mall), biaya proses pesanan tetap (mis. Rp1.250/pesanan), serta program opsional (Gratis Ongkir XTRA, Promo XTRA, dll.).
  - Kode **belum** memvalidasi: status verifikasi SAPA UMKM, asal produk (dalam negeri vs impor), kategori pengecualian, maupun apakah tanggal transaksi berada setelah aturan berlaku.
- **Rekomendasi label di UI/laporan:** Tampilkan sebagai *"potensi selisih biaya admin (simulasi)"*, bukan *"hak pengembalian pasti"*.

### 2. `RULE_2_COD_RETURN` — Biaya Retur COD

- **Sumber yang diperiksa:**
  - Pusat Bantuan / Seller Center Shopee Indonesia (kasus COD ditolak / gagal kirim oleh pembeli): ongkos kirim pengiriman awal dan retur ke penjual ditanggung sistem Shopee; retur akibat kesalahan penjual (rusak/salah kirim/kurang) tetap memiliki tanggung jawab penjual.
  - Pusat Bantuan / kebijakan publik TikTok Shop Indonesia (Tokopedia): kebijakan kontribusi biaya logistik retur sempat mengalami penyesuaian bersama Kementerian UMKM dan dapat berbeda menurut alasan retur serta periode kebijakan.
  - **Tidak ada** undang-undang/PMK yang secara seragam mewajibkan seluruh platform menetapkan `admin = Rp0` dan `shipping = Rp0` untuk setiap retur COD tanpa melihat penyebab.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - Semua baris dengan `is_cod_return = true` diasumsikan `expected_admin = 0` dan `expected_shipping = 0`.
  - Kode **belum** membedakan alasan retur (penolakan pembeli vs kesalahan penjual), marketplace, maupun status penyelesaian akhir retur.
  - **Asumsi lintas aturan (ditandai pada #3):** `gross_amount_idr` pada transaksi `is_cod_return = true` tetap dijumlahkan ke `gross_revenue_idr` batch dan otomatis masuk ke omzet kumulatif **Rule 4 (PMK 37/2025)**. Sebelum dipakai untuk data nyata, pastikan perlakuan retur pada peredaran bruto pajak bersama konsultan pajak.

### 3. `RULE_3_SHIPPING_FORENSICS` — Selisih Ongkos Kirim

- **Sumber / dasar:** Bukan regulasi pemerintah; merupakan pemeriksaan komersial berbasis:
  - Ekstraksi berat timbangan/resi melalui Gemini 2.5 Flash Vision (tervalidasi Zod) atau `synthetic_fallback`.
  - Estimasi tarif kurir via Biteship Sandbox API (timeout 4 detik) atau tabel tarif deterministik lokal (`source: "local_fallback"`).
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `expected_shipping_idr` berasal dari estimasi API sandbox atau tarif lokal, **bukan** tagihan final resmi kurir pada faktur/kontrak merchant.
  - Kode belum memperhitungkan berat volumetrik (`P×L×T / faktor`), asuransi, biaya layanan COD, diskon ongkir penjual, maupun subsidi ongkir platform.
  - Bila foto resi tidak ada atau tidak cocok (`tracking_number` / `transaction_id`), aturan tidak menerbitkan temuan selisih ongkir.
- **Batas klaim:** Data `local_fallback` atau estimasi sandbox wajib dilabeli **estimasi**, bukan bukti selisih tagihan terkonfirmasi.

### 4. `RULE_4_PMK37_TAX_RADAR` — Radar Ambang PPh 22 Rp500 Juta

- **Sumber otoritatif:**
  - [Abstrak resmi PMK No. 37 Tahun 2025 — JDIH Kemenkeu](https://www.jdih.kemenkeu.go.id/api/download/03b5aa58-a359-44cc-b883-af9a634caced/37%20Tahun%202025.pdf)
  - [Teks resmi PMK No. 37 Tahun 2025 (Pasal 6–8) — JDIH Kemenkeu](https://www.jdih.kemenkeu.go.id/api/download/ca01c2bc-8e46-4509-a7a5-a5ca13f84599/2025pmkeuangan037.pdf#page=7)
  - Referensi silang: `peraturan.go.id` dan `bpk.go.id` (judul lengkap: *Penunjukan Pihak Lain sebagai Pemungut Pajak Penghasilan serta Tata Cara Pemungutan, Penyetoran, dan Pelaporan Pajak Penghasilan yang Dipungut oleh Pihak Lain atas Penghasilan yang Diterima atau Diperoleh Pedagang Dalam Negeri dengan Mekanisme PMSE*).
- **Tanggal penetapan & berlaku:**
  - Ditetapkan: **11 Juni 2025**
  - Diundangkan & berlaku resmi: **14 Juli 2025**
- **Teks/fakta regulasi terverifikasi:**
  - **Bukan pajak baru**, melainkan pengalihan mekanisme pemungutan PPh Pasal 22 ke platform marketplace yang ditunjuk DJP.
  - **Tarif:** **0,5%** (`50 bps`) dari peredaran bruto yang tercantum di dokumen tagihan (**tidak termasuk PPN dan PPnBM**).
  - **Pengecualian Rp500.000.000:** Berlaku bagi **Wajib Pajak Orang Pribadi** dalam negeri dengan peredaran bruto sampai dengan Rp500.000.000 dalam 1 tahun pajak.
  - **Syarat administratif (Pasal 6):** Wajib Pajak Orang Pribadi harus menyampaikan identitas (NPWP/NIK) dan **surat pernyataan** omzet bermeterai (elektronik/tempel sesuai ketentuan bea meterai) kepada pihak marketplace agar tidak dipotong otomatis.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `PMK37_THRESHOLD_IDR = 500_000_000` dan `PMK37_PPH22_BPS = 50` sesuai regulasi resmi.
  - `PMK37_APPROACHING_THRESHOLD_IDR = 400_000_000` (`APPROACHING_THRESHOLD`) adalah **peringatan internal aplikasi**, bukan batas hukum.
  - Rumus menghitung `Math.floor((excess * 50) / 10000)` atas **kelebihan kumulatif** (`ytd_total - 500_000_000`), **bukan** pemungutan per dokumen tagihan oleh PMSE yang ditunjuk setelah status/batas berubah.
  - Kode **tidak** memeriksa: jenis Wajib Pajak (Orang Pribadi vs Badan), pemisahan PPN/PPnBM, status penunjukan marketplace oleh DJP, keberadaan surat pernyataan bermeterai, maupun pengurangan retur COD dari omzet.
  - **Peringatan agregasi:** Jangan menjumlahkan `estimated_pph22_idr` lintas beberapa batch karena `ytd_prior_revenue_idr` berisiko terhitung ulang.

### 5. `RULE_5_MARGIN_EROSION` — Erosi Margin SKU & Rekomendasi Harga

- **Sumber / dasar:** Tidak ada regulasi pemerintah; murni kebijakan internal/simulasi SettleGuard AI.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `DEFAULT_TARGET_MARGIN_BPS = 1500` (15,00%) dan `PRICE_ROUNDING_STEP_IDR = 500` (pembulatan ke atas kelipatan Rp500) adalah parameter simulasi yang dapat diubah per `StoreContext`.
  - `current_margin_bps` dihitung dari biaya admin aktual, sedangkan `recommended_price_idr` dan `projected_margin_bps` memakai rata-rata tertimbang diskon admin yang diharapkan (`getDiscountedAdminBps`). Bila toko belum lolos verifikasi SAPA UMKM, proyeksi margin bisa lebih optimistis dari realisasi.
  - Komponen biaya di luar transaksi (pengemasan, iklan, afiliasi, biaya proses pesanan tetap Rp1.250, retur barang) tidak dimasukkan.
  - Bila `cogs_estimated = true`, `confidence_score` diturunkan menjadi `0.85` dan hasil tetap bersifat *advisory* hingga disetujui manusia di Gate 3.

---

## Catatan Ketidaksesuaian Teks pada Dokumen PDF (Tindak Lanjut Terpisah)

Temuan pembacaan pada `src/lib/documents/pdf-generator.ts` (tidak diubah di #7 agar tetap dalam scope owner masing-masing / tiket #8 dan #11):

1. **Gate 1 Dispute Pack (`pdf-generator.ts:517`, `562`, `573`):** Subjudul menyebut `Permen UMKM No. 3/2026` tanpa disclaimer syarat SAPA UMKM / produk dalam negeri / tanggal berlaku; label `"TOTAL KLAIM / KEBOCORAN TERDETEKSI"` sebaiknya diperjelas sebagai potensi selisih simulasi agar tidak terbaca sebagai hak pengembalian pasti.
2. **Gate 2 Tax Declaration (`pdf-generator.ts:781`, `884`, `927`):** Teks sudah mencantumkan kata *"simulasi kepatuhan PMK 37/2025"*, namun belum mencantumkan syarat **WP Orang Pribadi**, **pemisahan PPN/PPnBM**, **penunjukan marketplace oleh DJP**, serta **kewajiban meterai** pada surat pernyataan resmi.

---

## Kontrak Metadata & Versi Aturan

Metadata terstruktur tersedia di `src/lib/rules/rule-metadata.ts` (mengimpor konstanta langsung dari `audit-rules.ts` tanpa mengubah rumus) dan diuji oleh `tests/rule-traceability.test.ts`. Modul ini siap dipakai oleh `#8` (bukti Audit Finding) dan `#11` (rekonsiliasi dashboard).

## Syarat Sebelum Penggunaan Data Merchant Nyata

1. Tinjau kontrak biaya layanan per toko, kategori produk, dan tanggal efektif transaksi terhadap Permen UMKM No. 3/2026 (serta verifikasi teks resmi Kepmen UMKM No. 398 Tahun 2026 bila dijadikan dasar).
2. Pastikan perlakuan retur COD dari kebijakan resmi masing-masing marketplace dan bukti final retur per pesanan.
3. Pisahkan nilai estimasi API/tarif lokal dari tagihan faktur kurir resmi.
4. Konsultasikan implementasi PMK 37/2025 (perhitungan per dokumen tagihan, PPN/PPnBM, status WP, meterai) dengan ahli pajak sebelum keluar dari mode simulasi.
5. Pertahankan nomor versi lama (`1.0.0-sim`) saat aturan baru ditambahkan agar hasil audit historis tetap dapat direproduksi.
