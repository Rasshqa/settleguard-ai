import {
  COD_RETURN_REF,
  DEFAULT_TARGET_MARGIN_BPS,
  MARGIN_EROSION_REF,
  PERMEN_UMKM_REF,
  PMK37_APPROACHING_THRESHOLD_IDR,
  PMK37_PPH22_BPS,
  PMK37_REF,
  PMK37_THRESHOLD_IDR,
  PRICE_ROUNDING_STEP_IDR,
  SHIPPING_FORENSICS_REF,
  SHOPEE_BASE_ADMIN_BPS,
  SHOPEE_DISCOUNTED_ADMIN_BPS,
  TIKTOK_BASE_ADMIN_BPS,
  TIKTOK_DISCOUNTED_ADMIN_BPS,
} from "@/lib/rules/audit-rules";

export type RuleId =
  | "RULE_1_ADMIN_DISCOUNT"
  | "RULE_2_COD_RETURN"
  | "RULE_3_SHIPPING_FORENSICS"
  | "RULE_4_PMK37_TAX_RADAR"
  | "RULE_5_MARGIN_EROSION";

export type RuleVerificationStatus =
  | "SIMULATED_PARTIAL"
  | "SIMULATED_ASSUMPTION"
  | "SIMULATED_ESTIMATE"
  | "VERIFIED_BASE_SIMULATED_LOGIC"
  | "SIMULATED_POLICY";

export interface RuleConditionSemantics {
  /** Syarat kumulatif agar pengecualian pemungutan berlaku. */
  appliesWhen: string;
  /** Hasil hukum bila surat pernyataan tersedia dan syarat terpenuhi. */
  whenStatementSubmitted: string;
  /** Hasil hukum bila surat pernyataan belum/tidak disampaikan. */
  whenStatementMissing: string;
  /** Hasil hukum bila omzet tahun berjalan melampaui batas. */
  whenThresholdExceeded: string;
  /** Penegasan bahwa tidak dipungut bukan berarti bebas pajak terutang. */
  underlyingTaxLiabilityNote: string;
}

export interface PolicySourceReference {
  provider: string;
  title: string;
  url: string;
  versionDate: string | null;
  accessedDate: string;
  periodOrScope: string;
  verified: boolean;
  verificationNote: string;
}

export interface RuleMetadata {
  id: RuleId;
  version: string;
  regulationRef: string;
  verificationStatus: RuleVerificationStatus;
  hasAuthoritativeBase: boolean;
  isSimulation: boolean;
  officialSourceUrls: readonly string[];
  platformPolicySources: readonly PolicySourceReference[];
  enactedDate: string | null;
  effectiveDate: string | null;
  /**
   * Tanggal mulai pelaksanaan pemungutan melalui marketplace (jika terpisah dari tanggal berlaku regulasi).
   * Contoh PMK 37/2025: regulasi berlaku 2025-07-14, pemungutan marketplace dimulai 2026-10-01.
   */
  marketplaceCollectionStartDate: string | null;
  /**
   * Tanggal Keputusan Dirjen Pajak tentang penunjukan penyelenggara PMSE pemungut (bila ada).
   */
  marketplaceDesignationDate: string | null;
  /**
   * Daftar penyelenggara PMSE yang secara eksplisit disebut telah ditunjuk pada sumber resmi.
   * Daftar ini tidak mengklaim seluruh marketplace otomatis tercakup.
   */
  designatedMarketplaceCollectors: readonly string[];
  /**
   * Penegasan batas cakupan pemungut marketplace (agar tidak disimpulkan berlaku untuk semua marketplace).
   */
  marketplaceCoverageNote: string | null;
  parameters: Readonly<Record<string, number>>;
  /**
   * Syarat agar pengecualian pemungutan/diskon berlaku (BUKAN daftar "lewati otomatis").
   * Bila syarat tidak terpenuhi, ketentuan pemungutan/tarif normal tetap berlaku.
   */
  collectionExemptionConditions: readonly string[];
  /**
   * Objek, kategori produk, atau jenis transaksi yang dikecualikan dari aturan/pemungutan.
   */
  objectExemptions: readonly string[];
  /**
   * Komponen yang dikeluarkan dari dasar penghitungan (bukan pengecualian transaksi).
   */
  calculationBaseExclusions: readonly string[];
  /**
   * Arah kondisi surat pernyataan (bila berlaku, mis. PMK 37/2025 Pasal 6 & 10).
   */
  statementConditionSemantics: RuleConditionSemantics | null;
  /**
   * Keterbatasan dan asumsi simulasi.
   */
  simulationCaveats: readonly string[];
  /**
   * Integrasi metadata ke Audit Finding ditangani pada Issue #8.
   */
  findingIntegrationStatus: "PENDING_ISSUE_8";
}

export const RULE_SET_VERSION = "2026.12-sim";

export const RULE_METADATA: Readonly<Record<RuleId, RuleMetadata>> = {
  RULE_1_ADMIN_DISCOUNT: {
    id: "RULE_1_ADMIN_DISCOUNT",
    version: "1.0.0-sim",
    regulationRef: PERMEN_UMKM_REF,
    verificationStatus: "SIMULATED_PARTIAL",
    hasAuthoritativeBase: true,
    isSimulation: true,
    officialSourceUrls: [
      "https://peraturan.go.id/id/perukm-no-3-tahun-2026",
      "https://peraturan.go.id/files/perukm-no-3-tahun-2026.pdf",
    ],
    platformPolicySources: [],
    enactedDate: "2026-06-15",
    effectiveDate: "2026-12-17",
    marketplaceCollectionStartDate: null,
    marketplaceDesignationDate: null,
    designatedMarketplaceCollectors: [],
    marketplaceCoverageNote: null,
    parameters: {
      shopee_base_admin_bps: SHOPEE_BASE_ADMIN_BPS,
      shopee_discounted_admin_bps: SHOPEE_DISCOUNTED_ADMIN_BPS,
      tiktok_base_admin_bps: TIKTOK_BASE_ADMIN_BPS,
      tiktok_discounted_admin_bps: TIKTOK_DISCOUNTED_ADMIN_BPS,
    },
    collectionExemptionConditions: [
      "Pelaku Usaha Mikro dan Kecil (UMK) terverifikasi melalui SAPA UMKM dan hanya menjual produk dalam negeri (Pasal 15 ayat (1)).",
      "Transaksi terjadi pada atau setelah tanggal berlaku ketentuan insentif (17 Desember 2026 berdasarkan masa transisi Pasal 22).",
    ],
    objectExemptions: [
      "Pangan olahan siap saji.",
      "Produk elektronik produksi industri besar dalam negeri.",
    ],
    calculationBaseExclusions: [
      "Biaya di luar layanan dasar: iklan, promosi mandiri, pengemasan, produksi, dan pengiriman.",
    ],
    statementConditionSemantics: null,
    simulationCaveats: [
      "Tarif Shopee 800->400 bps dan TikTok 650->325 bps adalah parameter demo, bukan kontrak toko.",
      "Aplikasi belum memverifikasi pendaftaran dan kelulusan SAPA UMKM.",
      "Kepmen teknis turunan (mis. Kepmen UMKM No. 398 Tahun 2026) belum diverifikasi teks resminya di repo ini.",
    ],
    findingIntegrationStatus: "PENDING_ISSUE_8",
  },
  RULE_2_COD_RETURN: {
    id: "RULE_2_COD_RETURN",
    version: "1.0.0-sim",
    regulationRef: COD_RETURN_REF,
    verificationStatus: "SIMULATED_ASSUMPTION",
    hasAuthoritativeBase: false,
    isSimulation: true,
    officialSourceUrls: [],
    platformPolicySources: [
      {
        provider: "Shopee Indonesia",
        title:
          "[Biaya Layanan] Bagaimana Biaya Layanan dikembalikan jika pesanan terbatalkan?",
        url: "https://help.shopee.co.id/portal/4/article/108667-[Biaya-Layanan]-Bagaimana-Biaya-Layanan-dikembalikan-jika-pesanan-terbatalkan",
        versionDate: null,
        accessedDate: "2026-12-31",
        periodOrScope:
          "Pengembalian Biaya Layanan saat transaksi dibatalkan/dana dikembalikan (penuh atau prorata sesuai S&K); bukan bukti universal untuk ongkir retur COD.",
        verified: true,
        verificationNote:
          "Teks artikel terbaca (HTTP 200), namun tanggal versi/berlaku tidak ditampilkan pada halaman.",
      },
      {
        provider: "Shopee Indonesia",
        title: "Seller Education Hub — artikel 15309 & 15310 (COD)",
        url: "https://seller.shopee.co.id/edu/article/15309",
        versionDate: null,
        accessedDate: "2026-12-31",
        periodOrScope:
          "Klaim ongkos kirim gagal kirim/retur COD pada Seller Education Hub Shopee.",
        verified: false,
        verificationNote:
          "HTTP 200 berupa shell SPA client-rendered; isi lengkap dan tanggal berlaku belum dapat diverifikasi lewat pengambilan HTTP non-browser.",
      },
      {
        provider: "TikTok Shop by Tokopedia",
        title: "Biaya Komisi Dinamis",
        url: "https://seller-id.tokopedia.com/university/essay?knowledge_id=6385751723132688",
        versionDate: "2026-09-16",
        accessedDate: "2026-12-31",
        periodOrScope:
          "Pesanan yang telah berhasil dikirim lalu dikembalikan (retur) atau di-refund: biaya komisi dinamis tidak dikembalikan ke seller.",
        verified: true,
        verificationNote:
          "Tertulis 'Updated at: 16/09/2026' dan kutipan retur/refund terbaca langsung.",
      },
      {
        provider: "TikTok Shop by Tokopedia",
        title: "Kebijakan Cash On Delivery",
        url: "https://seller-id.tokopedia.com/university/essay?knowledge_id=6837729296221954",
        versionDate: "2026-07-10",
        accessedDate: "2026-12-31",
        periodOrScope:
          "Seluruh seller & pembeli Tokopedia & TikTok Shop (transaksi lokal ke lokal, maks. COD Indonesia Rp25.000.000). Klaim ongkir retur Rp0 di semua kondisi belum dikonfirmasi dari halaman ini.",
        verified: true,
        verificationNote:
          "Tertulis 'Updated at: 10/07/2026'; cakupan umum COD terverifikasi, tetapi pembebasan universal ongkir retur Rp0 tetap belum terverifikasi.",
      },
      {
        provider: "TikTok Shop by Tokopedia",
        title:
          "Kompensasi Otomatis untuk Metode Pengembalian Barang secara Mandiri",
        url: "https://seller-id.tokopedia.com/university/essay?knowledge_id=6741721967052545",
        versionDate: "2025-10-24",
        accessedDate: "2026-12-31",
        periodOrScope:
          "Skema kompensasi pengembalian barang mandiri; tidak membuktikan pembebasan biaya universal pada semua retur COD.",
        verified: false,
        verificationNote:
          "Tertulis 'Updated at: 24/10/2025'; rincian penanggung ongkir retur per alasan belum diverifikasi penuh di repo ini.",
      },
    ],
    enactedDate: null,
    effectiveDate: null,
    marketplaceCollectionStartDate: null,
    marketplaceDesignationDate: null,
    designatedMarketplaceCollectors: [],
    marketplaceCoverageNote: null,
    parameters: {
      expected_admin_fee_idr: 0,
      expected_shipping_fee_idr: 0,
    },
    collectionExemptionConditions: [
      "Asumsi demo tidak memeriksa syarat kelayakan klaim pengembalian biaya per marketplace maupun status penyelesaian retur.",
    ],
    objectExemptions: [
      "Retur akibat kesalahan penjual (rusak, salah kirim, kurang) tidak otomatis bebas biaya.",
      "Pada TikTok Shop by Tokopedia, Biaya Komisi Dinamis atas pesanan yang sudah dikirim lalu diretur/refund tidak dikembalikan (per 16/09/2026).",
    ],
    calculationBaseExclusions: [],
    statementConditionSemantics: null,
    simulationCaveats: [
      "Asumsi admin Rp0 dan ongkir Rp0 tidak berlaku seragam di semua marketplace, komponen biaya, dan alasan retur.",
      "Baris is_cod_return=true saat ini tetap dijumlahkan ke gross_revenue_idr dan omzet PMK 37/2025.",
    ],
    findingIntegrationStatus: "PENDING_ISSUE_8",
  },
  RULE_3_SHIPPING_FORENSICS: {
    id: "RULE_3_SHIPPING_FORENSICS",
    version: "1.0.0-sim",
    regulationRef: SHIPPING_FORENSICS_REF,
    verificationStatus: "SIMULATED_ESTIMATE",
    hasAuthoritativeBase: false,
    isSimulation: true,
    officialSourceUrls: [],
    platformPolicySources: [],
    enactedDate: null,
    effectiveDate: null,
    marketplaceCollectionStartDate: null,
    marketplaceDesignationDate: null,
    designatedMarketplaceCollectors: [],
    marketplaceCoverageNote: null,
    parameters: {},
    collectionExemptionConditions: [],
    objectExemptions: [],
    calculationBaseExclusions: [
      "Perhitungan berat volumetrik kurir belum dimasukkan.",
      "Asuransi, biaya layanan COD, diskon ongkir penjual, dan subsidi ongkir platform belum dimasukkan.",
    ],
    statementConditionSemantics: null,
    simulationCaveats: [
      "Tarif Biteship Sandbox dan local_fallback adalah estimasi, bukan faktur resmi kurir.",
      "Temuan memerlukan bukti resi/timbangan yang cocok sebelum diperlakukan sebagai selisih terkonfirmasi.",
    ],
    findingIntegrationStatus: "PENDING_ISSUE_8",
  },
  RULE_4_PMK37_TAX_RADAR: {
    id: "RULE_4_PMK37_TAX_RADAR",
    version: "1.0.0-sim",
    regulationRef: PMK37_REF,
    verificationStatus: "VERIFIED_BASE_SIMULATED_LOGIC",
    hasAuthoritativeBase: true,
    isSimulation: true,
    officialSourceUrls: [
      "https://www.pajak.go.id/id/peraturan/QZdnBJmdY4-37-tahun-2025",
      "https://www.jdih.kemenkeu.go.id/api/download/03b5aa58-a359-44cc-b883-af9a634caced/37%20Tahun%202025.pdf",
      "https://www.jdih.kemenkeu.go.id/api/download/ca01c2bc-8e46-4509-a7a5-a5ca13f84599/2025pmkeuangan037.pdf#page=7",
      "https://pajak.go.id/id/siaran-pers/pemungutan-pph-pasal-22-melalui-marketplace-mulai-dilaksanakan-1-oktober-2026",
    ],
    platformPolicySources: [],
    enactedDate: "2025-06-11",
    effectiveDate: "2025-07-14",
    marketplaceCollectionStartDate: "2026-10-01",
    marketplaceDesignationDate: "2026-09-24",
    designatedMarketplaceCollectors: [
      "PT Shopee International Indonesia",
      "PT Global Digital Niaga Tbk",
      "PT Tokopedia",
      "PT Ecart Webportal Indonesia",
    ],
    marketplaceCoverageNote:
      "Tidak semua marketplace otomatis tercakup sebagai pemungut PPh Pasal 22. Menurut Siaran Pers DJP SP-23/2026 (2 Oktober 2026), pemungutan mulai 1 Oktober 2026 dilaksanakan oleh empat penyelenggara PMSE yang ditunjuk melalui Keputusan Dirjen Pajak tanggal 24 September 2026. Penunjukan entitas lain harus diverifikasi terhadap keputusan DJP tersendiri.",
    parameters: {
      approaching_threshold_idr: PMK37_APPROACHING_THRESHOLD_IDR,
      threshold_idr: PMK37_THRESHOLD_IDR,
      pph22_bps: PMK37_PPH22_BPS,
    },
    collectionExemptionConditions: [
      "Wajib Pajak Orang Pribadi dalam negeri (bukan Badan) dengan Peredaran Bruto pada Tahun Pajak berjalan sampai dengan Rp500.000.000 (Pasal 10 ayat (1) huruf a).",
      "Wajib menyampaikan identitas NPWP/NIK dan alamat korespondensi (Pasal 6 ayat (1)) serta surat pernyataan omzet <= Rp500.000.000 sesuai contoh format Lampiran (Pasal 6 ayat (2) & (10)) sebelum penghasilan diterima/diperoleh (Pasal 6 ayat (4)).",
      "Surat pernyataan wajib disampaikan kembali setiap awal Tahun Pajak berikutnya bila peredaran bruto tidak melebihi Rp4.800.000.000 dalam 1 Tahun Pajak (Pasal 6 ayat (5) huruf a).",
    ],
    objectExemptions: [
      "Jasa pengiriman/ekspedisi oleh WP orang pribadi dalam negeri sebagai mitra perusahaan aplikasi berbasis teknologi (Pasal 10 ayat (1) huruf b).",
      "Penjualan barang/jasa oleh Pedagang Dalam Negeri yang menyampaikan informasi Surat Keterangan Bebas (SKB) pemotongan/pemungutan PPh sesuai Pasal 6 ayat (3) (Pasal 10 ayat (1) huruf c).",
      "Penjualan pulsa dan kartu perdana (Pasal 10 ayat (1) huruf d).",
      "Penjualan emas perhiasan/batangan/batu permata sejenis oleh pabrikan, pedagang, atau pengusaha emas (Pasal 10 ayat (1) huruf e).",
      "Pengalihan hak atas tanah dan/atau bangunan atau perjanjian pengikatan jual beli beserta perubahannya (Pasal 10 ayat (1) huruf f).",
    ],
    calculationBaseExclusions: [
      "PPN (Pajak Pertambahan Nilai) dikeluarkan dari dasar penghitungan peredaran bruto pada dokumen tagihan (Pasal 8 ayat (1)).",
      "PPnBM (Pajak Penjualan atas Barang Mewah) dikeluarkan dari dasar penghitungan peredaran bruto pada dokumen tagihan (Pasal 8 ayat (1)).",
    ],
    statementConditionSemantics: {
      appliesWhen:
        "WP Orang Pribadi dalam negeri dengan omzet Tahun Pajak berjalan <= Rp500.000.000 DAN telah menyampaikan surat pernyataan Pasal 6 ayat (2) sebelum penghasilan diterima/diperoleh.",
      whenStatementSubmitted:
        "Pihak Lain TIDAK melakukan pemungutan PPh Pasal 22 (Pasal 10 ayat (1) huruf a).",
      whenStatementMissing:
        "Pengecualian TIDAK berlaku: meskipun omzet <= Rp500.000.000, transaksi tanpa surat pernyataan tetap wajib dipungut PPh Pasal 22 oleh Pihak Lain (Pasal 7 ayat (1)–(2)).",
      whenThresholdExceeded:
        "WP wajib menyampaikan surat pernyataan bahwa omzet melebihi Rp500.000.000 paling lambat akhir bulan saat terlampaui (Pasal 6 ayat (6)–(7)); Pihak Lain wajib mulai memungut PPh Pasal 22 pada awal bulan berikutnya setelah surat diterima (Pasal 7 ayat (3)).",
      underlyingTaxLiabilityNote:
        "Tidak dilakukan pemungutan menurut Pasal 10 ayat (1) tidak berarti bebas pajak: penghasilan tetap terutang PPh dan wajib disetor/dilaporkan sendiri sesuai ketentuan (Pasal 10 ayat (2)).",
    },
    simulationCaveats: [
      "Batas Rp400.000.000 (APPROACHING_THRESHOLD) adalah peringatan internal aplikasi, bukan ambang hukum.",
      "Simulasi menghitung 50 bps atas kelebihan kumulatif (Math.floor), bukan pemungutan per dokumen tagihan oleh PMSE.",
      "Fungsi evaluateTaxThresholdRadar saat ini belum menerima input status surat pernyataan Pasal 6 ayat (2), jenis Wajib Pajak, SKB, maupun pemisahan PPN/PPnBM.",
      "Teks batang tubuh Pasal 6–10 di pajak.go.id tidak mencantumkan kata 'meterai'; kewajiban bea meterai pada dokumen pernyataan perlu diverifikasi terpisah terhadap Lampiran dan UU Bea Meterai.",
      "PMK 37/2025 mulai berlaku 14 Juli 2025, sedangkan pelaksanaan pemungutan melalui marketplace dimulai 1 Oktober 2026 hanya untuk penyelenggara PMSE yang ditunjuk DJP (SP-23/2026); jangan menganggap semua marketplace otomatis tercakup.",
      "Jangan menjumlahkan estimated_pph22_idr lintas batch karena omzet sebelumnya dapat terhitung ulang.",
    ],
    findingIntegrationStatus: "PENDING_ISSUE_8",
  },
  RULE_5_MARGIN_EROSION: {
    id: "RULE_5_MARGIN_EROSION",
    version: "1.0.0-sim",
    regulationRef: MARGIN_EROSION_REF,
    verificationStatus: "SIMULATED_POLICY",
    hasAuthoritativeBase: false,
    isSimulation: true,
    officialSourceUrls: [],
    platformPolicySources: [],
    enactedDate: null,
    effectiveDate: null,
    marketplaceCollectionStartDate: null,
    marketplaceDesignationDate: null,
    designatedMarketplaceCollectors: [],
    marketplaceCoverageNote: null,
    parameters: {
      default_target_margin_bps: DEFAULT_TARGET_MARGIN_BPS,
      price_rounding_step_idr: PRICE_ROUNDING_STEP_IDR,
    },
    collectionExemptionConditions: [],
    objectExemptions: ["SKU dengan omzet bruto Rp0 dilewati dari evaluasi."],
    calculationBaseExclusions: [
      "Biaya pengemasan, iklan, afiliasi, dan biaya proses pesanan tetap berada di luar data transaksi.",
    ],
    statementConditionSemantics: null,
    simulationCaveats: [
      "Target margin 1500 bps dan pembulatan naik Rp500 adalah kebijakan simulasi yang dapat diubah per StoreContext.",
      "Proyeksi harga memakai diskon admin yang diharapkan; jika toko belum terverifikasi SAPA UMKM, margin aktual bisa lebih rendah.",
      "Rekomendasi harga bersifat advisory sampai disetujui manusia di Gate 3.",
    ],
    findingIntegrationStatus: "PENDING_ISSUE_8",
  },
};

export function getRuleMetadata(ruleId: RuleId): RuleMetadata {
  return RULE_METADATA[ruleId];
}

export function listRuleMetadata(): RuleMetadata[] {
  return Object.values(RULE_METADATA);
}
