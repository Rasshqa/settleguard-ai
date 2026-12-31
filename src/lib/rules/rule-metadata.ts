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

export interface RuleMetadata {
  id: RuleId;
  version: string;
  regulationRef: string;
  verificationStatus: RuleVerificationStatus;
  hasAuthoritativeBase: boolean;
  isSimulation: boolean;
  officialSourceUrls: readonly string[];
  enactedDate: string | null;
  effectiveDate: string | null;
  parameters: Readonly<Record<string, number>>;
  exclusions: readonly string[];
  simulationCaveats: readonly string[];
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
    enactedDate: "2026-06-15",
    effectiveDate: "2026-12-17",
    parameters: {
      shopee_base_admin_bps: SHOPEE_BASE_ADMIN_BPS,
      shopee_discounted_admin_bps: SHOPEE_DISCOUNTED_ADMIN_BPS,
      tiktok_base_admin_bps: TIKTOK_BASE_ADMIN_BPS,
      tiktok_discounted_admin_bps: TIKTOK_DISCOUNTED_ADMIN_BPS,
    },
    exclusions: [
      "Pangan olahan siap saji",
      "Produk elektronik produksi industri besar dalam negeri",
      "Biaya di luar layanan dasar (iklan, promosi mandiri, pengemasan, pengiriman)",
      "Transaksi sebelum tanggal berlaku ketentuan insentif",
    ],
    simulationCaveats: [
      "Tarif Shopee 800->400 bps dan TikTok 650->325 bps adalah parameter demo, bukan kontrak toko.",
      "Aplikasi belum memverifikasi pendaftaran dan kelulusan SAPA UMKM.",
      "Kepmen teknis turunan (mis. Kepmen UMKM No. 398 Tahun 2026) belum diverifikasi teks resminya di repo ini.",
    ],
  },
  RULE_2_COD_RETURN: {
    id: "RULE_2_COD_RETURN",
    version: "1.0.0-sim",
    regulationRef: COD_RETURN_REF,
    verificationStatus: "SIMULATED_ASSUMPTION",
    hasAuthoritativeBase: false,
    isSimulation: true,
    officialSourceUrls: [],
    enactedDate: null,
    effectiveDate: null,
    parameters: {
      expected_admin_fee_idr: 0,
      expected_shipping_fee_idr: 0,
    },
    exclusions: [
      "Retur akibat kesalahan penjual (rusak, salah kirim, kurang)",
      "Kontrak logistik marketplace yang membebankan kontribusi parsial kepada penjual",
    ],
    simulationCaveats: [
      "Asumsi admin Rp0 dan ongkir Rp0 belum berlaku seragam di semua marketplace dan alasan retur.",
      "Baris is_cod_return=true saat ini tetap dijumlahkan ke gross_revenue_idr dan omzet PMK 37/2025.",
    ],
  },
  RULE_3_SHIPPING_FORENSICS: {
    id: "RULE_3_SHIPPING_FORENSICS",
    version: "1.0.0-sim",
    regulationRef: SHIPPING_FORENSICS_REF,
    verificationStatus: "SIMULATED_ESTIMATE",
    hasAuthoritativeBase: false,
    isSimulation: true,
    officialSourceUrls: [],
    enactedDate: null,
    effectiveDate: null,
    parameters: {},
    exclusions: [
      "Perhitungan berat volumetrik kurir",
      "Asuransi, biaya layanan COD, dan subsidi ongkir platform",
    ],
    simulationCaveats: [
      "Tarif Biteship Sandbox dan local_fallback adalah estimasi, bukan faktur resmi kurir.",
      "Temuan memerlukan bukti resi/timbangan yang cocok sebelum diperlakukan sebagai selisih terkonfirmasi.",
    ],
  },
  RULE_4_PMK37_TAX_RADAR: {
    id: "RULE_4_PMK37_TAX_RADAR",
    version: "1.0.0-sim",
    regulationRef: PMK37_REF,
    verificationStatus: "VERIFIED_BASE_SIMULATED_LOGIC",
    hasAuthoritativeBase: true,
    isSimulation: true,
    officialSourceUrls: [
      "https://www.jdih.kemenkeu.go.id/api/download/03b5aa58-a359-44cc-b883-af9a634caced/37%20Tahun%202025.pdf",
      "https://www.jdih.kemenkeu.go.id/api/download/ca01c2bc-8e46-4509-a7a5-a5ca13f84599/2025pmkeuangan037.pdf#page=7",
    ],
    enactedDate: "2025-06-11",
    effectiveDate: "2025-07-14",
    parameters: {
      approaching_threshold_idr: PMK37_APPROACHING_THRESHOLD_IDR,
      threshold_idr: PMK37_THRESHOLD_IDR,
      pph22_bps: PMK37_PPH22_BPS,
    },
    exclusions: [
      "Wajib Pajak selain Orang Pribadi dalam negeri untuk pengecualian Rp500 juta",
      "PPN dan PPnBM dari dasar peredaran bruto",
      "Transaksi tanpa surat pernyataan bermeterai kepada marketplace",
    ],
    simulationCaveats: [
      "Batas Rp400.000.000 (APPROACHING_THRESHOLD) adalah peringatan internal aplikasi, bukan ambang hukum.",
      "Simulasi menghitung 50 bps atas kelebihan kumulatif (Math.floor), bukan pemungutan per dokumen tagihan oleh PMSE.",
      "Jangan menjumlahkan estimated_pph22_idr lintas batch karena omzet sebelumnya dapat terhitung ulang.",
    ],
  },
  RULE_5_MARGIN_EROSION: {
    id: "RULE_5_MARGIN_EROSION",
    version: "1.0.0-sim",
    regulationRef: MARGIN_EROSION_REF,
    verificationStatus: "SIMULATED_POLICY",
    hasAuthoritativeBase: false,
    isSimulation: true,
    officialSourceUrls: [],
    enactedDate: null,
    effectiveDate: null,
    parameters: {
      default_target_margin_bps: DEFAULT_TARGET_MARGIN_BPS,
      price_rounding_step_idr: PRICE_ROUNDING_STEP_IDR,
    },
    exclusions: [
      "Biaya pengemasan, iklan, afiliasi, dan biaya proses pesanan tetap di luar data transaksi",
      "SKU dengan omzet bruto Rp0",
    ],
    simulationCaveats: [
      "Target margin 1500 bps dan pembulatan naik Rp500 adalah kebijakan simulasi yang dapat diubah per StoreContext.",
      "Proyeksi harga memakai diskon admin yang diharapkan; jika toko belum terverifikasi SAPA UMKM, margin aktual bisa lebih rendah.",
      "Rekomendasi harga bersifat advisory sampai disetujui manusia di Gate 3.",
    ],
  },
};

export function getRuleMetadata(ruleId: RuleId): RuleMetadata {
  return RULE_METADATA[ruleId];
}

export function listRuleMetadata(): RuleMetadata[] {
  return Object.values(RULE_METADATA);
}
