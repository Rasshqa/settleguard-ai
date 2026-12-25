# CLIENT SPECIFICATION & REQUEST FOR PROPOSAL (RFP)
**Pemberi Tugas (Klien):** Komite Penyelenggara Tech League 2026 (GDG on Campus IPB University) & Perwakilan Asosiasi Seller UMK Digital Indonesia
**Pihak Pelaksana (Vendor):** Tim Pengembang Perangkat Lunak (SettleGuard AI)
**Proyek:** Pengembangan Sistem Agen AI Otonom Audit Settlement, Kepatuhan Pajak, dan Proteksi Margin Marketplace (*SettleGuard AI*)
**Tema Mandatori:** *Agentic Era: Human-AI Collaboration in the Digital Economy*

---

## 1. Latar Belakang & Mandat Klien
Klien membutuhkan sebuah aplikasi perangkat lunak utuh (*working software*) berbasis web yang memecahkan masalah nyata di sektor ekonomi digital Indonesia tahun 2026: **kebocoran margin dan beban kepatuhan regulasi pada seller UMK multi-marketplace (Shopee & TikTok Shop)**.

Vendor wajib membangun **SettleGuard AI** sebagai mitra kerja agen AI yang mampu mengaudit laporan *settlement* (CSV/Excel), mendeteksi anomali potongan biaya layanan (Permen UMKM 3/2026), memverifikasi selisih ongkir/retur COD secara multimodal, memantau akumulasi omzet bebas PPh 22 Rp500 juta (PMK 37/2025), serta menyusun draf banding dan penyesuaian harga SKU—dengan **kendali penuh tetap berada di tangan manusia (*Human-in-the-Loop*)**.

---

## 2. Persyaratan Teknis Mutlak (Mandatory Technical Compliance)
Vendor **WAJIB** memenuhi 4 pilar arsitektur agen AI berikut. Kegagalan memenuhi salah satu poin akan menggugurkan kelayakan produk:

1. **Beyond Text Generation (Bukan Chatbot Biasa):** Sistem dilarang keras hanya berupa antarmuka tanya-jawab teks (*prompt-response wrapper*). Agen wajib memicu proses komputasi, kalkulasi deterministik, dan aksi sistem nyata.
2. **Tool Calling & Action Execution:** Agen wajib berinteraksi secara terprogram dengan lingkungan eksternal/internal: membaca/menulis ke basis data (Neon PostgreSQL), memanggil API eksternal (Biteship Sandbox API dengan *fallback* lokal), mengekstrak bukti visual (Vision), serta men-generate dokumen resmi (PDF Banding & Surat Pernyataan Pajak).
3. **Reasoning & Task Decomposition:** Agen harus mampu menerima instruksi tingkat tinggi (misal: *"Audit laporan settlement bulan ini"*) dan memecahnya secara otonom menjadi sub-tugas terstruktur (normalisasi skema → audit aturan → cek ongkir → cek pajak → verifikasi angka → persiapan aksi).
4. **Human-in-the-Loop (HITL) Approval Gates:** Sistem wajib memiliki gerbang persetujuan (*checkpoint*) eksplisit yang menghentikan eksekusi agen sebelum aksi berisiko/permanen dijalankan. Manusia berhak melakukan **Approve**, **Edit**, atau **Reject** pada:
   * **Gate 1:** Pengajuan berkas banding sengketa ongkir/retur COD & diskon admin.
   * **Gate 2:** Penerbitan dokumen deklarasi pajak UMKM (PMK 37/2025).
   * **Gate 3:** Eksekusi simulasi perubahan harga jual SKU untuk proteksi margin.

---

## 3. Batasan Kualitas, Data, & Etika (Governance)
* **Data Sintetis / Open Data:** Seluruh data transaksi, nama toko, NPWP, dan resi yang digunakan pada aplikasi, video demo, dan presentasi **wajib** berupa data sintetis/fiktif atau *open data* berlisensi. Dilarang menggunakan data pribadi asli tanpa izin tertulis.
* **Anti-Halusinasi Finansial:** Perhitungan nominal Rupiah, persentase diskon, dan akumulasi omzet tidak boleh bergantung pada tebakan LLM. Wajib menggunakan fungsi kalkulasi deterministik (*fixed-point* integer Rupiah / *basis points*).
* **Orisinalitas & Deklarasi:** Kode inti wajib dibangun oleh tim selama periode lomba. Seluruh pustaka *open-source*, API pihak ketiga, dan alat bantu AI (seperti Copilot/Gemini/Claude) wajib dideklarasikan pada Proposal Teknis, Pitch Deck, dan Surat Pernyataan Orisinalitas.
* **Pembekuan Karya (Code Freeze):** Setelah tenggat waktu Preliminary (**6 Januari 2027, 23:59 WIB**), repositori kode, arsitektur, dan fitur inti bersifat final dan **dilarang diubah** hingga Tahap Final selesai.

---

## 4. Deliverable & Acceptance Criteria (Syarat Serah Terima)

### A. Tahap Preliminary (Deadline: 6 Januari 2027, 23:59 WIB)
| Deliverable | Spesifikasi Mutlak Klien |
| :--- | :--- |
| **1. Aplikasi Berjalan (Live URL)** | Deployed di **Vercel (Full-Stack Next.js 15)** & **Neon PostgreSQL**, dapat diakses **tanpa login** (1-klik Demo Instan + unggah mandiri), aktif minimal hingga **19 Januari 2027 (23:59 WIB)** (dan dijaga s.d. Awarding 30 Januari 2027). |
| **2. Repositori Publik (GitHub)** | Berstatus *Public*, memuat `README.md` lengkap (9 bagian wajib: header, fitur, tech stack, prerequisites, env vars, getting started, usage example, demo credentials, license). |
| **3. Video Demonstrasi** | Durasi ketat **90 detik – 3 menit**, resolusi min. 720p, **1-take berkelanjutan** (tanpa potongan penyembunyi error), menampilkan alur *end-to-end*, eksekusi *tool calling* nyata, dan gerbang HITL. Diunggah ke YouTube (Unlisted) / GDrive (Public). |
| **4. Proposal Teknis (PDF)** | Maks. 10 halaman isi (Times New Roman 12, spasi 1.5, margin 4-3-3-3, A4), format penamaan `SoftDev_Nama Tim_Nama Ketua Tim_Proposal.pdf`, maks. 10 MB, mencakup Daftar Pustaka IEEE (maks. 1 hal) & Lampiran (maks. 5 hal). |
| **5. Poster Karya (JPG/PNG)** | Rasio 4:5, resolusi `1080x1350 px`, maks. 5 MB, memuat identitas tim, judul, fitur/arsitektur, UI preview, dan **QR Code aktif tanpa login**. |
| **6. Surat Orisinalitas (PDF)** | Template resmi panitia, ditandatangani ketua tim + meterai digital, maks. 2 MB. |

### B. Tahap Final (Deadline Pitch Deck: 16 Jan 2027 | Live Demo: 17 Jan 2027)
* **Pitch Deck:** PDF maks. 15 slide (maks. 20 MB), wajib mencantumkan daftar *library/dependency* beserta lisensinya dan deklarasi penggunaan AI.
* **Live Demo & Q&A:** 10 menit presentasi + *live demo* langsung (wajib siapkan video cadangan jika terjadi kendala > 2 menit), dilanjutkan 10 menit tanya jawab teknis (*code ownership* & arsitektur).

---

## 5. Matriks Penilaian Klien (Target Skor Maksimal)
Vendor harus mengoptimalkan produk pada bobot evaluasi berikut:
* **Preliminary:** Implementasi Agen AI & HITL (**25%**), Fungsionalitas & Kualitas Teknis (**20%**), Identifikasi Masalah & Nilai Solusi (**20%**), Arsitektur Sistem (**15%**), UI/UX & Poster (**10%**), Dampak & Keberlanjutan (**10%**).
* **Final:** Live Demo & Eksekusi Agen AI (**30%**), Penguasaan Teknis & Q&A (**25%**), Fungsionalitas & Stabilitas (**20%**), Presentasi & Pitch Deck (**15%**), UI/UX & Kesiapan Pengguna (**10%**).
