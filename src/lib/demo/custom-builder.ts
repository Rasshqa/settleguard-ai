import {
  DEFAULT_STORE_CONTEXT,
  type DeterministicSummary,
  type StoreContext,
  type TransactionMarketplace,
} from "@/lib/domain/types";
import {
  runDeterministicAudit,
  type AuditFindingInput,
  type AuditTransactionRow,
  type ShippingComparisonInput,
  type SkuPriceRecommendation,
} from "@/lib/rules/audit-rules";
import { calculateLocalCourierRate } from "@/lib/tools/biteship";

export const SUPPORTED_COURIERS = [
  "JNE",
  "J&T",
  "SiCepat",
  "AnterAja",
] as const;

export const SUPPORTED_CITIES = [
  "Bogor",
  "Jakarta Selatan",
  "Bandung",
  "Surabaya",
  "Semarang",
  "Yogyakarta",
  "Medan",
  "Denpasar",
  "Makassar",
] as const;

export const CANONICAL_CSV_HEADERS = [
  "marketplace",
  "order_id",
  "sku_code",
  "tx_date",
  "quantity",
  "gross_amount_idr",
  "cogs_idr",
  "admin_fee_idr",
  "shipping_charged_idr",
  "net_payout_idr",
  "is_cod_return",
  "tracking_number",
  "courier",
  "origin_city",
  "destination_city",
  "billed_weight_gram",
] as const;

export const DRIFTED_CSV_HEADERS = [
  "Platform",
  "ID Orderan",
  "Kode Produk",
  "Tanggal Transaksi",
  "Jumlah",
  "Omzet Bruto",
  "Harga Pokok",
  "Biaya Layanan Platform",
  "Potongan Ekspedisi",
  "Dana Cair Bersih",
  "Status Retur COD",
  "No Resi",
  "Kurir",
  "Kota Asal",
  "Kota Tujuan",
  "Berat Ditagih (gr)",
] as const;

export type HeaderMode = "canonical" | "schema_drift";

export type DemoScenarioId =
  | "lengkap"
  | "lewat_pajak"
  | "kolom_berbeda"
  | "toko_sehat";

export type TestCaseKind =
  | "admin_overcharge"
  | "cod_return"
  | "shipping_mismatch"
  | "low_margin"
  | "healthy";

export interface CustomDemoRow {
  id: string;
  marketplace: TransactionMarketplace;
  order_id: string;
  sku_code: string;
  tx_date: string;
  quantity: number;
  gross_amount_idr: number;
  cogs_idr: number | null;
  admin_fee_idr: number;
  shipping_charged_idr: number;
  is_cod_return: boolean;
  tracking_number: string;
  courier: string;
  origin_city: string;
  destination_city: string;
  billed_weight_gram: number | null;
  include_shipping_evidence: boolean;
  actual_weight_gram: number | null;
  preset_evidence_url: string | null;
}

export interface CustomDemoScenario {
  id: DemoScenarioId;
  title: string;
  badge: string;
  description: string;
  header_mode: HeaderMode;
  store_context: StoreContext;
  rows: CustomDemoRow[];
}

export interface RowBadge {
  kind: "admin" | "cod" | "shipping" | "margin" | "healthy";
  label: string;
}

export interface CustomDemoAuditPreview {
  summary: DeterministicSummary;
  findings: AuditFindingInput[];
  skuRecommendations: SkuPriceRecommendation[];
  rowBadgesByOrderId: Record<string, RowBadge[]>;
  rowBadgesByRowId: Record<string, RowBadge[]>;
}

/**
 * Ensures every shipping-evidence row carries a deterministic, non-empty
 * tracking number so backend evidence matching stays 1-to-1 across modes.
 */
export function ensureDemoTrackingNumber(
  row: Pick<CustomDemoRow, "id" | "order_id" | "tracking_number">
): string {
  const existing = row.tracking_number.trim();
  if (existing) return existing;
  const fallback = (row.order_id.trim() || row.id)
    .replace(/[^A-Za-z0-9-]/g, "")
    .slice(0, 24)
    .toUpperCase();
  return `SG-RESI-${fallback || "DEMO"}`;
}

const DEFAULT_DATE = "2026-11-18";

function formatShortRupiah(amount: number): string {
  const safe = Math.max(0, Math.trunc(amount));
  const formatted = safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp${formatted}`;
}

function makeScenarioRow(
  overrides: Partial<CustomDemoRow> &
    Pick<
      CustomDemoRow,
      | "id"
      | "marketplace"
      | "order_id"
      | "sku_code"
      | "gross_amount_idr"
      | "admin_fee_idr"
    >
): CustomDemoRow {
  return {
    tx_date: DEFAULT_DATE,
    quantity: 1,
    cogs_idr: null,
    shipping_charged_idr: 0,
    is_cod_return: false,
    tracking_number: "",
    courier: "JNE",
    origin_city: "Bogor",
    destination_city: "Jakarta Selatan",
    billed_weight_gram: null,
    include_shipping_evidence: false,
    actual_weight_gram: null,
    preset_evidence_url: null,
    ...overrides,
  };
}

export const CUSTOM_DEMO_SCENARIOS: CustomDemoScenario[] = [
  {
    id: "lengkap",
    title: "Lengkap 5 Fitur",
    badge: "8 pesanan · mendekati batas pajak",
    description:
      "Uji admin berlebih Shopee & TikTok, retur COD, 2 bukti timbang ongkir, margin tipis, modal otomatis, dan omzet mendekati Rp500 juta.",
    header_mode: "canonical",
    store_context: {
      ...DEFAULT_STORE_CONTEXT,
      ytd_prior_revenue_idr: 465_000_000,
    },
    rows: [
      makeScenarioRow({
        id: "l-1",
        marketplace: "shopee",
        order_id: "SHP-UJI-001",
        sku_code: "KNS-ARABIKA-GAYO-250",
        tx_date: "2026-11-02",
        quantity: 10,
        gross_amount_idr: 2_000_000,
        cogs_idr: 1_200_000,
        admin_fee_idr: 160_000, // 8% instead of 4%
        tracking_number: "SG-UJI-SHP-01",
        courier: "JNE",
        origin_city: "Bogor",
        destination_city: "Jakarta Selatan",
        billed_weight_gram: 2500,
      }),
      makeScenarioRow({
        id: "l-2",
        marketplace: "tiktok_shop",
        order_id: "TTS-UJI-002",
        sku_code: "KNS-ESPRESSO-BLEND-500",
        tx_date: "2026-11-04",
        quantity: 8,
        gross_amount_idr: 2_400_000,
        cogs_idr: 1_440_000,
        admin_fee_idr: 156_000, // 6.5% instead of 3.25%
        tracking_number: "SG-UJI-TTS-02",
        courier: "J&T",
        origin_city: "Bogor",
        destination_city: "Bandung",
        billed_weight_gram: 4000,
      }),
      makeScenarioRow({
        id: "l-3",
        marketplace: "shopee",
        order_id: "SHP-UJI-003",
        sku_code: "KNS-ARABIKA-GAYO-250",
        tx_date: "2026-11-06",
        quantity: 4,
        gross_amount_idr: 800_000,
        cogs_idr: 480_000,
        admin_fee_idr: 64_000,
        shipping_charged_idr: 28_000,
        is_cod_return: true,
        tracking_number: "SG-UJI-COD-03",
        courier: "JNE",
        origin_city: "Bogor",
        destination_city: "Medan",
        billed_weight_gram: 1000,
      }),
      makeScenarioRow({
        id: "l-4",
        marketplace: "shopee",
        order_id: "SHP-UJI-004",
        sku_code: "KNS-TUMBLER-BUNDLE",
        tx_date: "2026-11-08",
        quantity: 6,
        gross_amount_idr: 1_800_000,
        cogs_idr: 1_080_000,
        admin_fee_idr: 72_000,
        shipping_charged_idr: 30_000, // JNE Bogor->Jakarta 3kg billed vs 2kg actual (1200g)
        tracking_number: "SG-JNE-2026-001",
        courier: "JNE",
        origin_city: "Bogor",
        destination_city: "Jakarta Selatan",
        billed_weight_gram: 3000,
        include_shipping_evidence: true,
        actual_weight_gram: 1200,
        preset_evidence_url: "/demo/evidence-1.png",
      }),
      makeScenarioRow({
        id: "l-5",
        marketplace: "tiktok_shop",
        order_id: "TTS-UJI-005",
        sku_code: "KNS-LIBERIKA-250",
        tx_date: "2026-11-10",
        quantity: 8,
        gross_amount_idr: 1_600_000,
        cogs_idr: 960_000,
        admin_fee_idr: 52_000,
        shipping_charged_idr: 42_000, // J&T Bogor->Bandung 2.5kg billed vs 1kg actual (1000g)
        tracking_number: "SG-JNT-2026-002",
        courier: "J&T",
        origin_city: "Bogor",
        destination_city: "Bandung",
        billed_weight_gram: 2500,
        include_shipping_evidence: true,
        actual_weight_gram: 1000,
        preset_evidence_url: "/demo/evidence-2.png",
      }),
      makeScenarioRow({
        id: "l-6",
        marketplace: "shopee",
        order_id: "SHP-UJI-006",
        sku_code: "KNS-ROBUSTA-1KG",
        tx_date: "2026-11-12",
        quantity: 10,
        gross_amount_idr: 2_000_000,
        cogs_idr: 1_760_000, // Thin margin ~8%
        admin_fee_idr: 80_000,
        shipping_charged_idr: 0,
        tracking_number: "SG-UJI-MRG-06",
        courier: "SiCepat",
        origin_city: "Bogor",
        destination_city: "Semarang",
        billed_weight_gram: 10000,
      }),
      makeScenarioRow({
        id: "l-7",
        marketplace: "tiktok_shop",
        order_id: "TTS-UJI-007",
        sku_code: "KNS-DRIPBAG-10",
        tx_date: "2026-11-14",
        quantity: 10,
        gross_amount_idr: 1_500_000,
        cogs_idr: null, // Intentionally blank to test default_cogs_bps fallback
        admin_fee_idr: 48_750,
        shipping_charged_idr: 0,
        tracking_number: "SG-UJI-EST-07",
        courier: "AnterAja",
        origin_city: "Bogor",
        destination_city: "Yogyakarta",
        billed_weight_gram: 2000,
      }),
      makeScenarioRow({
        id: "l-8",
        marketplace: "shopee",
        order_id: "SHP-UJI-008",
        sku_code: "KNS-ESPRESSO-BLEND-500",
        tx_date: "2026-11-16",
        quantity: 7,
        gross_amount_idr: 2_100_000,
        cogs_idr: 1_260_000,
        admin_fee_idr: 84_000,
        shipping_charged_idr: 0,
        tracking_number: "SG-UJI-OK-08",
        courier: "JNE",
        origin_city: "Bogor",
        destination_city: "Jakarta Selatan",
        billed_weight_gram: 3500,
      }),
    ],
  },
  {
    id: "lewat_pajak",
    title: "Lewat Batas Pajak",
    badge: ">Rp500 jt · PPh 22 Rp100.000",
    description:
      "Simulasi omzet tahunan melewati Rp500 juta sehingga estimasi PPh 22 (0,5% dari kelebihan) langsung muncul.",
    header_mode: "canonical",
    store_context: {
      ...DEFAULT_STORE_CONTEXT,
      ytd_prior_revenue_idr: 495_000_000,
    },
    rows: [
      makeScenarioRow({
        id: "p-1",
        marketplace: "shopee",
        order_id: "SHP-TAX-001",
        sku_code: "KNS-ARABIKA-GAYO-250",
        tx_date: "2026-11-05",
        quantity: 25,
        gross_amount_idr: 5_000_000,
        cogs_idr: 3_000_000,
        admin_fee_idr: 400_000, // 8% instead of 4%
      }),
      makeScenarioRow({
        id: "p-2",
        marketplace: "tiktok_shop",
        order_id: "TTS-TAX-002",
        sku_code: "KNS-ESPRESSO-BLEND-500",
        tx_date: "2026-11-08",
        quantity: 20,
        gross_amount_idr: 6_000_000,
        cogs_idr: 3_600_000,
        admin_fee_idr: 195_000,
      }),
      makeScenarioRow({
        id: "p-3",
        marketplace: "shopee",
        order_id: "SHP-TAX-003",
        sku_code: "KNS-TUMBLER-BUNDLE",
        tx_date: "2026-11-11",
        quantity: 15,
        gross_amount_idr: 4_500_000,
        cogs_idr: 2_700_000,
        admin_fee_idr: 180_000,
      }),
      makeScenarioRow({
        id: "p-4",
        marketplace: "tiktok_shop",
        order_id: "TTS-TAX-004",
        sku_code: "KNS-ROBUSTA-1KG",
        tx_date: "2026-11-14",
        quantity: 25,
        gross_amount_idr: 5_000_000,
        cogs_idr: 4_350_000, // Thin margin ~9.75%
        admin_fee_idr: 162_500,
      }),
      makeScenarioRow({
        id: "p-5",
        marketplace: "shopee",
        order_id: "SHP-TAX-005",
        sku_code: "KNS-LIBERIKA-250",
        tx_date: "2026-11-17",
        quantity: 20,
        gross_amount_idr: 4_500_000,
        cogs_idr: 2_700_000,
        admin_fee_idr: 180_000,
      }),
    ],
  },
  {
    id: "kolom_berbeda",
    title: "Format Kolom Berbeda",
    badge: "6 pesanan · uji deteksi kolom",
    description:
      "Data dikirim dengan nama kolom non-standar (ID Orderan, Omzet Bruto, Biaya Layanan Platform) untuk menguji pemetaan otomatis.",
    header_mode: "schema_drift",
    store_context: {
      ...DEFAULT_STORE_CONTEXT,
      ytd_prior_revenue_idr: 380_000_000,
    },
    rows: [
      makeScenarioRow({
        id: "k-1",
        marketplace: "shopee",
        order_id: "DRF-UJI-001",
        sku_code: "KNS-ARABIKA-GAYO-250",
        tx_date: "2026-11-01",
        quantity: 5,
        gross_amount_idr: 1_000_000,
        cogs_idr: 600_000,
        admin_fee_idr: 80_000, // 8% instead of 4%
      }),
      makeScenarioRow({
        id: "k-2",
        marketplace: "tiktok_shop",
        order_id: "DRF-UJI-002",
        sku_code: "KNS-ESPRESSO-BLEND-500",
        tx_date: "2026-11-03",
        quantity: 6,
        gross_amount_idr: 1_200_000,
        cogs_idr: 720_000,
        admin_fee_idr: 78_000, // 6.5% instead of 3.25%
      }),
      makeScenarioRow({
        id: "k-3",
        marketplace: "shopee",
        order_id: "DRF-UJI-003",
        sku_code: "KNS-TUMBLER-BUNDLE",
        tx_date: "2026-11-05",
        quantity: 3,
        gross_amount_idr: 600_000,
        cogs_idr: 360_000,
        admin_fee_idr: 48_000,
        shipping_charged_idr: 20_000,
        is_cod_return: true,
      }),
      makeScenarioRow({
        id: "k-4",
        marketplace: "shopee",
        order_id: "DRF-UJI-004",
        sku_code: "KNS-LIBERIKA-250",
        tx_date: "2026-11-07",
        quantity: 4,
        gross_amount_idr: 1_000_000,
        cogs_idr: 600_000,
        admin_fee_idr: 40_000,
        shipping_charged_idr: 38_000, // SiCepat Bogor->Surabaya 2kg billed vs 1kg actual (850g)
        tracking_number: "SG-SCP-2026-003",
        courier: "SiCepat",
        origin_city: "Bogor",
        destination_city: "Surabaya",
        billed_weight_gram: 2000,
        include_shipping_evidence: true,
        actual_weight_gram: 850,
        preset_evidence_url: "/demo/evidence-3.png",
      }),
      makeScenarioRow({
        id: "k-5",
        marketplace: "tiktok_shop",
        order_id: "DRF-UJI-005",
        sku_code: "KNS-MATCHA-LATTE-250",
        tx_date: "2026-11-09",
        quantity: 10,
        gross_amount_idr: 1_600_000,
        cogs_idr: 1_360_000, // Thin margin ~11.75%
        admin_fee_idr: 52_000,
      }),
      makeScenarioRow({
        id: "k-6",
        marketplace: "shopee",
        order_id: "DRF-UJI-006",
        sku_code: "KNS-ARABIKA-GAYO-250",
        tx_date: "2026-11-11",
        quantity: 4,
        gross_amount_idr: 800_000,
        cogs_idr: null, // Tests estimated COGS through drifted headers
        admin_fee_idr: 32_000,
      }),
    ],
  },
  {
    id: "toko_sehat",
    title: "Toko Sehat",
    badge: "0 kebocoran · status pajak aman",
    description:
      "Semua potongan sudah sesuai aturan dan margin sehat. Cocok untuk memastikan sistem tidak membuat tuduhan palsu.",
    header_mode: "canonical",
    store_context: {
      ...DEFAULT_STORE_CONTEXT,
      ytd_prior_revenue_idr: 220_000_000,
    },
    rows: [
      makeScenarioRow({
        id: "s-1",
        marketplace: "shopee",
        order_id: "SHP-OK-001",
        sku_code: "KNS-ARABIKA-GAYO-250",
        tx_date: "2026-11-01",
        quantity: 5,
        gross_amount_idr: 1_000_000,
        cogs_idr: 600_000,
        admin_fee_idr: 40_000, // Exact 4%
      }),
      makeScenarioRow({
        id: "s-2",
        marketplace: "tiktok_shop",
        order_id: "TTS-OK-002",
        sku_code: "KNS-ESPRESSO-BLEND-500",
        tx_date: "2026-11-03",
        quantity: 4,
        gross_amount_idr: 1_200_000,
        cogs_idr: 700_000,
        admin_fee_idr: 39_000, // Exact 3.25%
      }),
      makeScenarioRow({
        id: "s-3",
        marketplace: "shopee",
        order_id: "SHP-OK-003",
        sku_code: "KNS-TUMBLER-BUNDLE",
        tx_date: "2026-11-06",
        quantity: 6,
        gross_amount_idr: 1_800_000,
        cogs_idr: 1_050_000,
        admin_fee_idr: 72_000, // Exact 4%
      }),
      makeScenarioRow({
        id: "s-4",
        marketplace: "tiktok_shop",
        order_id: "TTS-OK-004",
        sku_code: "KNS-LIBERIKA-250",
        tx_date: "2026-11-09",
        quantity: 5,
        gross_amount_idr: 1_000_000,
        cogs_idr: 600_000,
        admin_fee_idr: 32_500, // Exact 3.25%
      }),
    ],
  },
];

export function cloneScenario(id: DemoScenarioId): CustomDemoScenario {
  const found =
    CUSTOM_DEMO_SCENARIOS.find((s) => s.id === id) ?? CUSTOM_DEMO_SCENARIOS[0];
  return {
    ...found,
    store_context: { ...found.store_context },
    rows: found.rows.map((r) => ({ ...r })),
  };
}

export function createTestCaseRow(
  kind: TestCaseKind,
  existingCount: number
): CustomDemoRow {
  const seq = String(existingCount + 1).padStart(3, "0");
  const stamp = `${Date.now().toString(36).slice(-4).toUpperCase()}-${seq}`;

  switch (kind) {
    case "admin_overcharge":
      return makeScenarioRow({
        id: `row-${stamp}`,
        marketplace: "shopee",
        order_id: `SHP-ADM-${seq}`,
        sku_code: "KNS-ARABIKA-GAYO-250",
        quantity: 5,
        gross_amount_idr: 1_000_000,
        cogs_idr: 600_000,
        admin_fee_idr: 80_000, // 8% instead of 4%
      });
    case "cod_return":
      return makeScenarioRow({
        id: `row-${stamp}`,
        marketplace: "shopee",
        order_id: `SHP-COD-${seq}`,
        sku_code: "KNS-TUMBLER-BUNDLE",
        quantity: 2,
        gross_amount_idr: 600_000,
        cogs_idr: 360_000,
        admin_fee_idr: 48_000,
        shipping_charged_idr: 24_000,
        is_cod_return: true,
        tracking_number: `SG-COD-${stamp}`,
      });
    case "shipping_mismatch":
      return makeScenarioRow({
        id: `row-${stamp}`,
        marketplace: "shopee",
        order_id: `SHP-ONG-${seq}`,
        sku_code: "KNS-LIBERIKA-250",
        quantity: 4,
        gross_amount_idr: 1_000_000,
        cogs_idr: 600_000,
        admin_fee_idr: 40_000,
        shipping_charged_idr: 30_000, // Billed 3kg JNE Jabodetabek (30k) vs actual 900g (10k)
        tracking_number: `SG-ONG-${stamp}`,
        courier: "JNE",
        origin_city: "Bogor",
        destination_city: "Jakarta Selatan",
        billed_weight_gram: 3000,
        include_shipping_evidence: true,
        actual_weight_gram: 900,
        preset_evidence_url: null,
      });
    case "low_margin":
      return makeScenarioRow({
        id: `row-${stamp}`,
        marketplace: "tiktok_shop",
        order_id: `TTS-MRG-${seq}`,
        sku_code: `KNS-TIPIS-${seq}`,
        quantity: 10,
        gross_amount_idr: 1_000_000,
        cogs_idr: 880_000, // Thin margin ~8.75%
        admin_fee_idr: 32_500,
      });
    case "healthy":
    default:
      return makeScenarioRow({
        id: `row-${stamp}`,
        marketplace: "shopee",
        order_id: `SHP-OK-${seq}`,
        sku_code: "KNS-ESPRESSO-BLEND-500",
        quantity: 4,
        gross_amount_idr: 1_200_000,
        cogs_idr: 700_000,
        admin_fee_idr: 48_000, // Exact 4%
      });
  }
}

export function previewCustomDemoAudit(
  rows: CustomDemoRow[],
  storeContext: StoreContext
): CustomDemoAuditPreview {
  const defaultCogsBps = Math.min(
    9900,
    Math.max(0, Math.trunc(storeContext.default_cogs_bps))
  );

  const txRows: AuditTransactionRow[] = rows.map((r) => {
    const gross = Math.max(0, Math.trunc(r.gross_amount_idr));
    const adminFee = Math.max(0, Math.trunc(r.admin_fee_idr));
    const shippingCharged = Math.max(0, Math.trunc(r.shipping_charged_idr));
    const hasCogs = typeof r.cogs_idr === "number" && r.cogs_idr > 0;
    const cogsIdr = hasCogs
      ? Math.trunc(r.cogs_idr as number)
      : Math.floor((gross * defaultCogsBps) / 10000);

    return {
      id: r.id,
      marketplace: r.marketplace,
      order_id: r.order_id.trim() || r.id,
      sku_code: r.sku_code.trim() || "SKU-CUSTOM",
      tx_date: r.tx_date || DEFAULT_DATE,
      quantity: Math.max(1, Math.trunc(r.quantity)),
      gross_amount_idr: gross,
      cogs_idr: cogsIdr,
      cogs_estimated: !hasCogs,
      admin_fee_idr: adminFee,
      shipping_charged_idr: shippingCharged,
      net_payout_idr: gross - adminFee - shippingCharged,
      is_cod_return: Boolean(r.is_cod_return),
      tracking_number: r.tracking_number.trim() || null,
      courier: r.courier.trim() || null,
      origin_city: r.origin_city.trim() || null,
      destination_city: r.destination_city.trim() || null,
      billed_weight_gram:
        typeof r.billed_weight_gram === "number"
          ? Math.max(0, Math.trunc(r.billed_weight_gram))
          : null,
      evidence_image_url: r.include_shipping_evidence
        ? r.preset_evidence_url ?? "custom://evidence"
        : null,
    };
  });

  const shippingComparisons: ShippingComparisonInput[] = [];
  for (const r of rows) {
    if (
      r.include_shipping_evidence &&
      !r.is_cod_return &&
      typeof r.actual_weight_gram === "number" &&
      r.actual_weight_gram > 0
    ) {
      const rate = calculateLocalCourierRate(
        r.origin_city || "Bogor",
        r.destination_city || "Jakarta Selatan",
        r.actual_weight_gram,
        r.courier || "JNE"
      );
      shippingComparisons.push({
        transaction_id: r.id,
        tracking_number: r.tracking_number.trim() || null,
        expected_shipping_idr: rate.expected_shipping_idr,
        actual_weight_gram: Math.trunc(r.actual_weight_gram),
        billed_weight_gram: r.billed_weight_gram ?? null,
        billed_weight_kg: rate.billed_weight_kg,
        source: "local_fallback",
        vision_confidence: 0.97,
        vision_source: "synthetic_fallback",
      });
    }
  }

  const audit = runDeterministicAudit(txRows, storeContext, shippingComparisons);

  const erodedBySku = new Map<string, number>();
  for (const rec of audit.skuRecommendations) {
    erodedBySku.set(rec.sku_code, rec.current_margin_bps);
  }

  const rowBadgesByOrderId: Record<string, RowBadge[]> = {};
  const rowBadgesByRowId: Record<string, RowBadge[]> = {};
  const rowsById = new Map<string, CustomDemoRow>();
  for (const r of rows) {
    rowsById.set(r.id, r);
    rowBadgesByRowId[r.id] = [];
    if (!(r.order_id in rowBadgesByOrderId)) {
      rowBadgesByOrderId[r.order_id] = [];
    }
  }

  for (const finding of audit.findings) {
    if (finding.finding_type === "MARGIN_EROSION") continue;
    const txId =
      typeof finding.transaction_id === "string" && finding.transaction_id.trim()
        ? finding.transaction_id.trim()
        : "";
    const orderId =
      typeof finding.details.order_id === "string"
        ? finding.details.order_id
        : "";

    let badge: RowBadge | null = null;
    if (finding.finding_type === "ADMIN_DISCOUNT_MISSING") {
      badge = {
        kind: "admin",
        label: `Admin +${formatShortRupiah(finding.discrepancy_idr)}`,
      };
    } else if (finding.finding_type === "COD_RETURN_OVERCHARGE") {
      badge = {
        kind: "cod",
        label: `Retur COD +${formatShortRupiah(finding.discrepancy_idr)}`,
      };
    } else if (finding.finding_type === "SHIPPING_DISCREPANCY") {
      badge = {
        kind: "shipping",
        label: `Ongkir +${formatShortRupiah(finding.discrepancy_idr)}`,
      };
    }
    if (!badge) continue;

    if (txId && rowsById.has(txId)) {
      rowBadgesByRowId[txId].push(badge);
    } else if (orderId) {
      for (const r of rows) {
        if (r.order_id === orderId) {
          rowBadgesByRowId[r.id].push(badge);
        }
      }
    }

    if (orderId) {
      const targetOrder =
        rowBadgesByOrderId[orderId] ?? (rowBadgesByOrderId[orderId] = []);
      targetOrder.push(badge);
    }
  }

  for (const r of rows) {
    const targetRow = rowBadgesByRowId[r.id] ?? (rowBadgesByRowId[r.id] = []);
    const targetOrder =
      rowBadgesByOrderId[r.order_id] ?? (rowBadgesByOrderId[r.order_id] = []);
    if (!r.is_cod_return) {
      const marginBps = erodedBySku.get(r.sku_code.trim());
      if (marginBps !== undefined) {
        const pct = (marginBps / 100).toFixed(1).replace(".", ",");
        const marginBadge: RowBadge = {
          kind: "margin",
          label: `Margin ${pct}%`,
        };
        targetRow.push(marginBadge);
        targetOrder.push(marginBadge);
      }
    }
    if (targetRow.length === 0) {
      targetRow.push({ kind: "healthy", label: "Normal" });
    }
    if (targetOrder.length === 0) {
      targetOrder.push({ kind: "healthy", label: "Normal" });
    }
  }

  return {
    summary: audit.summary,
    findings: audit.findings,
    skuRecommendations: audit.skuRecommendations,
    rowBadgesByOrderId,
    rowBadgesByRowId,
  };
}

function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  if (typeof value === "number") return raw;
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function serializeCustomDemoToCsv(
  rows: CustomDemoRow[],
  headerMode: HeaderMode
): string {
  const headers =
    headerMode === "schema_drift" ? DRIFTED_CSV_HEADERS : CANONICAL_CSV_HEADERS;

  const lines: string[] = [headers.join(",")];
  for (const r of rows) {
    const gross = Math.max(0, Math.trunc(r.gross_amount_idr));
    const adminFee = Math.max(0, Math.trunc(r.admin_fee_idr));
    const shipping = Math.max(0, Math.trunc(r.shipping_charged_idr));
    const netPayout = gross - adminFee - shipping;
    const cogsValue =
      typeof r.cogs_idr === "number" && r.cogs_idr > 0
        ? Math.trunc(r.cogs_idr)
        : "";
    const billedWeightValue =
      typeof r.billed_weight_gram === "number"
        ? Math.max(0, Math.trunc(r.billed_weight_gram))
        : "";
    const returnFlag =
      headerMode === "schema_drift"
        ? r.is_cod_return
          ? "ya"
          : "tidak"
        : r.is_cod_return
          ? "true"
          : "false";

    const values: Array<string | number> = [
      r.marketplace,
      r.order_id.trim(),
      r.sku_code.trim(),
      r.tx_date,
      Math.max(1, Math.trunc(r.quantity)),
      gross,
      cogsValue,
      adminFee,
      shipping,
      netPayout,
      returnFlag,
      r.tracking_number.trim(),
      r.courier.trim(),
      r.origin_city.trim(),
      r.destination_city.trim(),
      billedWeightValue,
    ];
    lines.push(values.map((v) => sanitizeCsvCell(v)).join(","));
  }

  return lines.join("\n");
}
