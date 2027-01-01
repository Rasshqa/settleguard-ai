# Matriks Keterlacakan Regulasi & Aturan Simulasi (§4.2 · Issue #7)

> **Ruang lingkup:** Dokumen ini melengkapi [docs/rules/REVIEW.md](../rules/REVIEW.md) dengan matriks keterlacakan resmi untuk seluruh 5 aturan deterministik di `src/lib/rules/audit-rules.ts`.
> **Batas hukum:** SettleGuard AI saat ini berjalan dalam mode **simulasi data sintetis**. Tidak ada hasil perhitungan yang membuktikan hak pengembalian dana, kewajiban pajak final, atau kepastian klaim diterima marketplace. Tidak ada rumus finansial yang diubah pada tiket ini.
> **Status integrasi:** Metadata versi di `src/lib/rules/rule-metadata.ts` **belum** terpasang otomatis ke objek `AuditFinding`; integrasi tersebut menunggu **Issue #8**.

---

## Ringkasan Status Verifikasi

| ID Aturan | Versi | Finding Type / Fungsi | Rujukan Utama | Status Verifikasi | Dasar Hukum Terverifikasi? | Mode Aplikasi |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| `RULE_1_ADMIN_DISCOUNT` | `1.0.0-sim` | `ADMIN_DISCOUNT_MISSING` | Permen UMKM No. 3/2026 | `SIMULATED_PARTIAL` | Ya (ketentuan umum) | Simulasi (tarif demo, syarat SAPA UMKM belum dicek) |
| `RULE_2_COD_RETURN` | `1.0.0-sim` | `COD_RETURN_OVERCHARGE` | Kebijakan Retur COD Platform | `SIMULATED_ASSUMPTION` | Tidak (berbeda per platform, komponen, dan alasan retur) | Simulasi (asumsi selalu Rp0) |
| `RULE_3_SHIPPING_FORENSICS` | `1.0.0-sim` | `SHIPPING_DISCREPANCY` | Bukti Timbang Resi & Tarif Kurir | `SIMULATED_ESTIMATE` | N/A (komersial / logistik) | Estimasi (Biteship Sandbox / `local_fallback`) |
| `RULE_4_PMK37_TAX_RADAR` | `1.0.0-sim` | `evaluateTaxThresholdRadar` | PMK No. 37 Tahun 2025 | `VERIFIED_BASE_SIMULATED_LOGIC` | Ya (ambang Rp500 jt, tarif 0,5%, Pasal 6–8 & 10) | Simulasi kumulatif (belum cek surat pernyataan & bukan per tagihan PMSE) |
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
  - Masa transisi **Pasal 22**: Ketentuan Pasal 4, 5, 15, 16, dan 17 mulai berlaku **6 (enam) bulan setelah pengundangan** (**17 Desember 2026**).
  - *Catatan belum terverifikasi:* Rujukan teknis turunan **Kepmen UMKM No. 398 Tahun 2026** beserta tanggal pembukaan pendaftaran di pemberitaan sekunder belum diverifikasi teks resminya di repo ini.
- **Pemisahan syarat, pengecualian objek, dan pengurang dasar:**
  - **Syarat berlakunya keringanan (`collectionExemptionConditions`):** Pelaku **UMK** terverifikasi melalui **SAPA UMKM**, hanya menjual **produk dalam negeri**, dan transaksi terjadi pada/setelah **17 Desember 2026**.
  - **Pengecualian objek (`objectExemptions`):** Pangan olahan siap saji dan produk elektronik produksi industri besar dalam negeri.
  - **Pengurang / di luar dasar biaya (`calculationBaseExclusions`):** Iklan, promosi mandiri, pengemasan, produksi, dan pengiriman (bukan biaya layanan dasar).
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `SHOPEE_BASE_ADMIN_BPS = 800` → `SHOPEE_DISCOUNTED_ADMIN_BPS = 400` dan `TIKTOK_BASE_ADMIN_BPS = 650` → `TIKTOK_DISCOUNTED_ADMIN_BPS = 325` adalah **parameter demo**, bukan tarif kontrak toko aktual.
  - Kode **belum** memvalidasi status SAPA UMKM, asal produk (dalam negeri vs impor), kategori pengecualian, maupun tanggal efektif transaksi.
- **Rekomendasi label di UI/laporan:** Tampilkan sebagai *"potensi selisih biaya admin (simulasi)"*, bukan *"hak pengembalian pasti"*.

### 2. `RULE_2_COD_RETURN` — Biaya Retur COD

- **Matriks sumber platform (diakses `2026-12-31`):**

| Platform | Dokumen / Tautan Langsung | Tanggal Versi / Update | Tanggal Akses | Cakupan & Periode | Status Verifikasi | Catatan Penting |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| Shopee Indonesia | [[Biaya Layanan] Bagaimana Biaya Layanan dikembalikan jika pesanan terbatalkan?](https://help.shopee.co.id/portal/4/article/108667-[Biaya-Layanan]-Bagaimana-Biaya-Layanan-dikembalikan-jika-pesanan-terbatalkan) | Tidak ditampilkan di halaman | `2026-12-31` | Pengembalian **Biaya Layanan** saat transaksi dibatalkan / dana dikembalikan (penuh atau prorata sesuai S&K) | Terverifikasi terbatas | Hanya membahas **Biaya Layanan** pada pembatalan/refund, **bukan** bukti universal bahwa seluruh biaya admin & ongkir retur COD selalu `Rp0`. |
| Shopee Indonesia | [Seller Education Hub — Artikel 15309 (COD)](https://seller.shopee.co.id/edu/article/15309) *(lihat juga artikel `15310`)* | Tidak diketahui | `2026-12-31` | Ketentuan gagal kirim / ongkos kirim retur COD di Shopee Seller Education Hub | **Belum terverifikasi** | HTTP 200 berupa shell SPA client-rendered; isi lengkap dan tanggal berlaku tidak dapat diverifikasi lewat pengambilan HTTP non-browser. |
| TikTok Shop by Tokopedia | [Biaya Komisi Dinamis](https://seller-id.tokopedia.com/university/essay?knowledge_id=6385751723132688) | `16/09/2026` (`Updated at: 16/09/2026`) | `2026-12-31` | Pesanan yang berhasil dikirim lalu dikembalikan (retur) atau di-refund | Terverifikasi | Kutipan langsung: biaya komisi dinamis untuk pesanan yang telah berhasil dikirim namun diretur/refund **tidak dikembalikan ke seller**. Ini membantah asumsi universal `admin = Rp0` di semua retur. |
| TikTok Shop by Tokopedia | [Kebijakan Cash On Delivery](https://seller-id.tokopedia.com/university/essay?knowledge_id=6837729296221954) | `10/07/2026` (`Updated at: 10/07/2026`) | `2026-12-31` | Seluruh seller & pelanggan Tokopedia & TikTok Shop; transaksi lokal ke lokal, maks. COD Indonesia `Rp25.000.000` | Terverifikasi (cakupan umum COD) | Klaim pembebasan universal ongkir retur `Rp0` di semua alasan retur **belum dapat dikonfirmasi** dari halaman ini. |
| TikTok Shop by Tokopedia | [Kompensasi Otomatis untuk Metode Pengembalian Barang secara Mandiri](https://seller-id.tokopedia.com/university/essay?knowledge_id=6741721967052545) | `24/10/2025` (`Updated at: 24/10/2025`) | `2026-12-31` | Prosedur kompensasi pengembalian barang secara mandiri | **Belum terverifikasi** (detail penanggung biaya) | Tanggal versi terbaca, tetapi rincian penanggung ongkir per alasan retur belum diverifikasi penuh di repo ini. |

- **Kesimpulan batas klaim:** **Tidak ada** dasar regulasi atau kebijakan platform universal yang membuktikan bahwa `expected_admin = Rp0` dan `expected_shipping = Rp0` berlaku di semua platform, komponen biaya, dan alasan retur.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - Semua baris dengan `is_cod_return = true` diasumsikan `expected_admin = 0` dan `expected_shipping = 0`.
  - **Asumsi lintas aturan (ditandai pada #3):** `gross_amount_idr` pada transaksi `is_cod_return = true` tetap dijumlahkan ke `gross_revenue_idr` batch dan otomatis masuk ke omzet kumulatif **Rule 4 (PMK 37/2025)**. Perlakuan retur terhadap peredaran bruto pajak wajib dikonfirmasi sebelum dipakai untuk data nyata.

### 3. `RULE_3_SHIPPING_FORENSICS` — Selisih Ongkos Kirim

- **Sumber / dasar:** Bukan regulasi pemerintah; merupakan pemeriksaan komersial berbasis:
  - Ekstraksi berat timbangan/resi melalui Gemini 2.5 Flash Vision (tervalidasi Zod) atau `synthetic_fallback`.
  - Estimasi tarif kurir via Biteship Sandbox API (timeout 4 detik) atau tabel tarif deterministik lokal (`source: "local_fallback"`).
- **Pengurang / komponen di luar dasar (`calculationBaseExclusions`):** Berat volumetrik (`P×L×T / faktor`), asuransi, biaya layanan COD, diskon ongkir penjual, dan subsidi ongkir platform.
- **Batas klaim:** Data `local_fallback` atau estimasi sandbox wajib dilabeli **estimasi**, bukan bukti selisih tagihan terkonfirmasi.

### 4. `RULE_4_PMK37_TAX_RADAR` — Radar Ambang PPh 22 Rp500 Juta

- **Sumber otoritatif (diakses `2026-12-31` & `2027-01-01`):**
  - Teks resmi peraturan DJP (HTTP 200, Pasal 6, 7, 8, dan 10 diverifikasi langsung): [PMK No. 37 Tahun 2025 — Direktorat Jenderal Pajak](https://www.pajak.go.id/id/peraturan/QZdnBJmdY4-37-tahun-2025)
  - Abstrak resmi: [PMK No. 37 Tahun 2025 — JDIH Kemenkeu](https://www.jdih.kemenkeu.go.id/api/download/03b5aa58-a359-44cc-b883-af9a634caced/37%20Tahun%202025.pdf)
  - Teks PDF resmi: [PMK No. 37 Tahun 2025 (Pasal 6–8) — JDIH Kemenkeu](https://www.jdih.kemenkeu.go.id/api/download/ca01c2bc-8e46-4509-a7a5-a5ca13f84599/2025pmkeuangan037.pdf#page=7)
  - Siaran pers pelaksanaan pemungutan marketplace (HTTP 200, diakses `2027-01-01`, dipublikasikan `2 Oktober 2026`, tertanggal Jakarta `1 Oktober 2026`, lampiran `SP-23_2026`): [Pemungutan PPh Pasal 22 Melalui Marketplace Mulai Dilaksanakan 1 Oktober 2026 — Direktorat Jenderal Pajak](https://pajak.go.id/id/siaran-pers/pemungutan-pph-pasal-22-melalui-marketplace-mulai-dilaksanakan-1-oktober-2026)
  - *Catatan tautan:* URL penjelasan DJP `https://pajak.go.id/en/node/117021` mengembalikan **HTTP 404** saat diakses langsung pada `2026-12-31`, sehingga verifikasi pasal mengacu pada halaman teks resmi DJP di atas bersama PDF JDIH Kemenkeu.
- **Pemisahan tanggal regulasi vs pelaksanaan pemungutan marketplace:**

| Tahap | Tanggal | Field Metadata (`rule-metadata.ts`) | Sumber & Keterangan |
| :--- | :--- | :--- | :--- |
| Penetapan PMK 37/2025 | **11 Juni 2025** | `enactedDate: "2025-06-11"` | PMK No. 37 Tahun 2025 |
| Mulai berlaku PMK 37/2025 | **14 Juli 2025** | `effectiveDate: "2025-07-14"` | PMK No. 37 Tahun 2025 (pengundangan & berlaku) |
| Penunjukan 4 penyelenggara PMSE | **24 September 2026** | `marketplaceDesignationDate: "2026-09-24"` | Keputusan Direktur Jenderal Pajak (dirujuk SP-23/2026) |
| Mulai pelaksanaan pemungutan marketplace | **1 Oktober 2026** | `marketplaceCollectionStartDate: "2026-10-01"` | Siaran Pers DJP SP-23/2026 (sebelumnya diberi waktu penyesuaian s.d. `31 Oktober 2026`; penyesuaian waktu tidak mengubah substansi PMK 37/2025) |

- **Batas cakupan pemungut marketplace (BUKAN otomatis semua marketplace):**
  - Berdasarkan SP-23/2026, pemungutan PPh Pasal 22 mulai 1 Oktober 2026 dilaksanakan oleh **empat penyelenggara PMSE yang telah ditunjuk** melalui Keputusan Dirjen Pajak tanggal 24 September 2026 (`designatedMarketplaceCollectors`):
    1. PT Shopee International Indonesia
    2. PT Global Digital Niaga Tbk
    3. PT Tokopedia
    4. PT Ecart Webportal Indonesia
  - **Jangan mengklaim semua marketplace otomatis tercakup.** Platform atau entitas lain baru wajib memungut apabila ditunjuk secara resmi melalui Keputusan Dirjen Pajak. Untuk **TikTok Shop**, status cakupan sebagai pemungut tidak diasumsikan otomatis dan harus diverifikasi tersendiri terhadap keputusan penunjukan DJP (termasuk apakah transaksi diproses melalui entitas PT Tokopedia yang ditunjuk atau entitas berbeda).
- **Pemisahan tegas (Pasal 6, 7, 8, dan 10 PMK 37/2025):**

| Kategori | Field di `rule-metadata.ts` | Dasar Pasal | Isi Utama |
| :--- | :--- | :--- | :--- |
| **Syarat pengecualian omzet Orang Pribadi** | `collectionExemptionConditions` | Pasal 6 ayat (1), (2), (4), (5)(a), (10) jo. Pasal 10 ayat (1) huruf a | Berlaku hanya bagi **WP Orang Pribadi** dalam negeri dengan omzet Tahun Pajak berjalan `<= Rp500.000.000` yang telah menyampaikan NPWP/NIK, alamat korespondensi, **dan surat pernyataan** sesuai contoh format Lampiran sebelum penghasilan diterima/diperoleh (disampaikan ulang setiap awal Tahun Pajak berikutnya bila omzet `<= Rp4,8 miliar`). |
| **Pengecualian objek / transaksi** | `objectExemptions` | Pasal 10 ayat (1) huruf b–f | (b) jasa pengiriman/ekspedisi oleh WP OP mitra aplikasi teknologi; (c) penjualan oleh pedagang yang menyampaikan SKB pemotongan/pemungutan PPh (`Pasal 6 ayat (3)`); (d) pulsa dan kartu perdana; (e) emas perhiasan/batangan/batu permata oleh pabrikan/pedagang/pengusaha emas; (f) pengalihan hak atas tanah/bangunan atau PPJB. |
| **Pengurang dasar penghitungan** | `calculationBaseExclusions` | Pasal 8 ayat (1) | Tarif `0,5%` (`50 bps`) dihitung dari Peredaran Bruto pada dokumen tagihan **tidak termasuk PPN dan PPnBM**. |

- **Arah kondisi surat pernyataan (KRITIS — `statementConditionSemantics`):**

| Omzet Tahun Pajak Berjalan | Status Surat Pernyataan Pasal 6 ayat (2) | Akibat Pemungutan oleh Pihak Lain (PMSE) | Dasar Pasal |
| :--- | :--- | :--- | :--- |
| `<= Rp500.000.000` (WP OP) | **Tersedia & disampaikan sebelum penghasilan diterima** | **TIDAK memungut** PPh Pasal 22 | Pasal 10 ayat (1) huruf a jo. Pasal 6 ayat (2) & (4) |
| `<= Rp500.000.000` (WP OP) | **ABSEN / belum disampaikan** | **Pengecualian TIDAK berlaku — tetap wajib memungut** PPh Pasal 22 | Pasal 7 ayat (1)–(2) (syarat Pasal 10 ayat (1) huruf a tidak terpenuhi) |
| `> Rp500.000.000` | Wajib menyampaikan surat pernyataan terbaru paling lambat **akhir bulan** saat batas terlampaui | **Wajib mulai memungut** PPh Pasal 22 pada **awal bulan berikutnya** setelah surat diterima | Pasal 6 ayat (6)–(7) jo. Pasal 7 ayat (3) |

  - **Catatan Pasal 10 ayat (2):** Penghasilan yang tidak dipungut oleh Pihak Lain **tetap terutang PPh** dan wajib dipotong/dipungut, disetor, serta dilaporkan sendiri oleh Wajib Pajak sesuai ketentuan perundang-undangan perpajakan.
  - **Koreksi catatan meterai:** Teks batang tubuh Pasal 6–10 pada halaman resmi DJP **tidak** memuat kata `"meterai"`; Pasal 6 ayat (10) merujuk pada contoh format dalam Lampiran PMK. Ketentuan bea meterai pada dokumen pernyataan perlu diverifikasi terpisah terhadap Lampiran dan UU Bea Meterai.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `PMK37_THRESHOLD_IDR = 500_000_000` dan `PMK37_PPH22_BPS = 50` sesuai regulasi resmi.
  - `PMK37_APPROACHING_THRESHOLD_IDR = 400_000_000` (`APPROACHING_THRESHOLD`) adalah **peringatan internal aplikasi**, bukan batas hukum.
  - Rumus menghitung `Math.floor((excess * 50) / 10000)` atas **kelebihan kumulatif** (`ytd_total - 500_000_000`), **bukan** pemungutan per dokumen tagihan oleh PMSE.
  - `evaluateTaxThresholdRadar` **belum menerima** input status surat pernyataan Pasal 6 ayat (2), jenis Wajib Pajak, SKB, maupun pemisahan PPN/PPnBM.
  - **Peringatan agregasi:** Jangan menjumlahkan `estimated_pph22_idr` lintas batch karena `ytd_prior_revenue_idr` berisiko terhitung ulang.

### 5. `RULE_5_MARGIN_EROSION` — Erosi Margin SKU & Rekomendasi Harga

- **Sumber / dasar:** Tidak ada regulasi pemerintah; murni kebijakan internal/simulasi SettleGuard AI.
- **Interpretasi & asumsi simulasi di kode (`audit-rules.ts`):**
  - `DEFAULT_TARGET_MARGIN_BPS = 1500` (15,00%) dan `PRICE_ROUNDING_STEP_IDR = 500` (pembulatan ke atas kelipatan Rp500) adalah parameter simulasi yang dapat diubah per `StoreContext`.
  - `current_margin_bps` memakai biaya admin aktual, sedangkan `recommended_price_idr` dan `projected_margin_bps` memakai rata-rata tertimbang diskon admin yang diharapkan (`getDiscountedAdminBps`).
  - Komponen biaya di luar transaksi (pengemasan, iklan, afiliasi, biaya proses pesanan tetap) tidak dimasukkan.
  - Bila `cogs_estimated = true`, `confidence_score` diturunkan menjadi `0.85` dan hasil tetap bersifat *advisory* hingga disetujui manusia di Gate 3.

---

## Catatan Ketidaksesuaian Teks pada Dokumen PDF (Tindak Lanjut Terpisah)

Temuan pembacaan pada `src/lib/documents/pdf-generator.ts` (tidak diubah di #7):

1. **Gate 1 Dispute Pack (`pdf-generator.ts:517`, `562`, `573`):** Subjudul menyebut `Permen UMKM No. 3/2026` tanpa disclaimer syarat SAPA UMKM / produk dalam negeri / tanggal berlaku.
2. **Gate 2 Tax Declaration (`pdf-generator.ts:781`, `884`, `927`):** Belum mencantumkan secara eksplisit syarat **WP Orang Pribadi**, **kewajiban surat pernyataan Pasal 6 ayat (2)** (serta akibat bila absen), **pemisahan PPN/PPnBM**, dan **penunjukan marketplace oleh DJP**.

---

## Kontrak Metadata & Versi Aturan

Metadata terstruktur tersedia di `src/lib/rules/rule-metadata.ts` (mengimpor konstanta langsung dari `audit-rules.ts` tanpa mengubah rumus) dan diuji oleh `tests/rule-traceability.test.ts` yang dipisahkan menjadi tiga kelompok tegas:

1. **Kontrak metadata statis & sumber resmi:** memeriksa versi, tanggal regulasi vs tanggal mulai pemungutan marketplace, daftar PMSE yang ditunjuk (tanpa klaim universal), tautan kebijakan platform bertanggal, dan keselarasan konstanta.
2. **Fixture kebijakan deklaratif (tidak dieksekusi oleh `audit-rules.ts`):** pasangan fixture omzet sama (`Rp450.000.000`) dengan status surat pernyataan Pasal 6 ayat (2) tersedia vs absen. Tes ini hanya mendokumentasikan kontrak aturan dan menegaskan bahwa `evaluateTaxThresholdRadar` belum menerima status surat pernyataan.
3. **Pemeriksaan perhitungan nyata pada fungsi simulasi `audit-rules.ts`:** menguji batas aktual `getDiscountedAdminBps`, `evaluateTaxThresholdRadar` (±1 di sekitar ambang dan PPh 22 Rp1 pertama), serta `roundUpToStep` menggunakan parameter dari metadata versi `1.0.0-sim`.

Status integrasi ke objek `AuditFinding` adalah `PENDING_ISSUE_8` — akan dipasang pada **Issue #8** (bukti Audit Finding) dan dikonsumsi di **Issue #11** (rekonsiliasi dashboard).

## Syarat Sebelum Penggunaan Data Merchant Nyata

1. Tinjau kontrak biaya layanan per toko, kategori produk, dan tanggal efektif transaksi terhadap Permen UMKM No. 3/2026 (serta verifikasi teks resmi Kepmen UMKM No. 398 Tahun 2026 bila dijadikan dasar).
2. Verifikasi artikel Shopee Seller Education Hub (`15309`, `15310`) dari akun Seller Centre dan detail penanggung biaya pada setiap alasan retur TikTok Shop by Tokopedia.
3. Pisahkan nilai estimasi API/tarif lokal dari tagihan faktur kurir resmi.
4. Konsultasikan implementasi PMK 37/2025 (status WP, surat pernyataan Pasal 6 ayat (2)/(6), PPN/PPnBM, pemungutan per dokumen tagihan, dan kewajiban bea meterai Lampiran) dengan ahli pajak sebelum keluar dari mode simulasi.
5. Pertahankan nomor versi lama (`1.0.0-sim`) saat aturan baru ditambahkan agar hasil audit historis tetap dapat direproduksi.
