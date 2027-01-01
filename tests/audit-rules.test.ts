import { describe, expect, it, vi } from "vitest";
import {
  CANONICAL_HEADER_HASH,
  DEFAULT_STORE_CONTEXT,
  SCHEMA_DRIFT_DEMO_ROWS,
  SCHEMA_DRIFT_HEADERS,
  STANDARD_DEMO_TRANSACTIONS,
  STANDARD_EVIDENCE_REFS,
  SYNTHETIC_EVIDENCE_META,
  computeHeaderHash,
} from "@/lib/demo/bundles";
import type { SettlementTransactionInput, StoreContext } from "@/lib/domain/types";
import * as dbPool from "@/lib/db/pool";
import {
  inferSchemaMappingDeterministic,
  lookupOrInferSchema,
  normalizeRowsToTransactions,
} from "@/lib/normalizer/schema-normalizer";
import {
  PMK37_APPROACHING_THRESHOLD_IDR,
  PMK37_THRESHOLD_IDR,
  computeProjectedMarginBps,
  computeRecommendedUnitPriceIdr,
  evaluateTaxThresholdRadar,
  formatMarginErosionRef,
  roundUpToStep,
  runDeterministicAudit,
  type AuditTransactionRow,
  type ShippingComparisonInput,
} from "@/lib/rules/audit-rules";
import { checkBiteshipRate, calculateLocalCourierRate } from "@/lib/tools/biteship";
import { extractWeighingEvidence } from "@/lib/tools/vision-extractor";

function makeBaseTx(
  overrides: Partial<SettlementTransactionInput> = {}
): SettlementTransactionInput {
  const gross = overrides.gross_amount_idr ?? 1_000_000;
  const admin = overrides.admin_fee_idr ?? 40_000;
  const shipping = overrides.shipping_charged_idr ?? 0;
  return {
    marketplace: "shopee",
    order_id: "ORD-TEST-001",
    sku_code: "SKU-TEST-A",
    tx_date: "2026-11-10",
    quantity: 1,
    gross_amount_idr: gross,
    cogs_idr: 500_000,
    cogs_estimated: false,
    admin_fee_idr: admin,
    shipping_charged_idr: shipping,
    net_payout_idr: gross - admin - shipping,
    is_cod_return: false,
    tracking_number: "TRK-001",
    courier: "JNE",
    origin_city: "Bogor",
    destination_city: "Jakarta Selatan",
    billed_weight_gram: 1000,
    evidence_image_url: null,
    ...overrides,
  };
}

describe("Rule 1: Permen UMKM 3/2026 admin fee discount", () => {
  it("flags Shopee non-return orders charged 800 bps instead of 400 bps", () => {
    const tx = makeBaseTx({
      marketplace: "shopee",
      gross_amount_idr: 1_000_000,
      admin_fee_idr: 80_000,
    });
    const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
    const finding = result.findings.find(
      (f) => f.finding_type === "ADMIN_DISCOUNT_MISSING"
    );
    expect(finding).toBeDefined();
    expect(finding?.expected_amount_idr).toBe(40_000);
    expect(finding?.actual_amount_idr).toBe(80_000);
    expect(finding?.discrepancy_idr).toBe(40_000);
    expect(finding?.regulation_ref).toContain("3/2026");
    expect(result.summary.admin_discount_leakage_idr).toBe(40_000);
  });

  it("flags TikTok Shop non-return orders charged 650 bps instead of 325 bps", () => {
    const tx = makeBaseTx({
      marketplace: "tiktok_shop",
      gross_amount_idr: 1_000_000,
      admin_fee_idr: 65_000,
    });
    const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
    const finding = result.findings.find(
      (f) => f.finding_type === "ADMIN_DISCOUNT_MISSING"
    );
    expect(finding).toBeDefined();
    expect(finding?.expected_amount_idr).toBe(32_500);
    expect(finding?.actual_amount_idr).toBe(65_000);
    expect(finding?.discrepancy_idr).toBe(32_500);
    expect(result.summary.admin_discount_leakage_idr).toBe(32_500);
  });

  it("does not flag compliant Shopee (400 bps) or TikTok Shop (325 bps) orders", () => {
    const result = runDeterministicAudit(
      [
        makeBaseTx({
          order_id: "S-OK",
          marketplace: "shopee",
          gross_amount_idr: 1_000_000,
          admin_fee_idr: 40_000,
        }),
        makeBaseTx({
          order_id: "T-OK",
          marketplace: "tiktok_shop",
          gross_amount_idr: 1_000_000,
          admin_fee_idr: 32_500,
        }),
      ],
      DEFAULT_STORE_CONTEXT,
      []
    );
    expect(
      result.findings.filter((f) => f.finding_type === "ADMIN_DISCOUNT_MISSING")
    ).toHaveLength(0);
  });

  it("uses integer floor for fractional Rupiah expected admin fee", () => {
    // TikTok 325 bps of 1001 => floor(325325 / 10000) = 32
    const tx = makeBaseTx({
      marketplace: "tiktok_shop",
      gross_amount_idr: 1001,
      cogs_idr: 400,
      admin_fee_idr: 33,
    });
    const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
    const finding = result.findings.find(
      (f) => f.finding_type === "ADMIN_DISCOUNT_MISSING"
    );
    expect(finding?.expected_amount_idr).toBe(32);
    expect(finding?.discrepancy_idr).toBe(1);
    expect(Number.isInteger(finding?.expected_amount_idr)).toBe(true);
  });
});

describe("Rule 2: COD return overcharge", () => {
  it("expects Rp0 admin and Rp0 shipping on COD return orders", () => {
    const tx = makeBaseTx({
      order_id: "COD-1",
      is_cod_return: true,
      admin_fee_idr: 64_000,
      shipping_charged_idr: 24_000,
    });
    const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
    const codFindings = result.findings.filter(
      (f) => f.finding_type === "COD_RETURN_OVERCHARGE"
    );
    expect(codFindings).toHaveLength(1);
    expect(codFindings[0]?.expected_amount_idr).toBe(0);
    expect(codFindings[0]?.actual_amount_idr).toBe(88_000);
    expect(codFindings[0]?.discrepancy_idr).toBe(88_000);
    // Must not also emit ADMIN_DISCOUNT_MISSING or SHIPPING_DISCREPANCY for COD return
    expect(
      result.findings.filter((f) => f.finding_type === "ADMIN_DISCOUNT_MISSING")
    ).toHaveLength(0);
    expect(
      result.findings.filter((f) => f.finding_type === "SHIPPING_DISCREPANCY")
    ).toHaveLength(0);
    expect(result.summary.cod_return_leakage_idr).toBe(88_000);
  });

  it("does not flag COD return with Rp0 admin and Rp0 shipping", () => {
    const tx = makeBaseTx({
      is_cod_return: true,
      admin_fee_idr: 0,
      shipping_charged_idr: 0,
    });
    const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
    expect(
      result.findings.filter((f) => f.finding_type === "COD_RETURN_OVERCHARGE")
    ).toHaveLength(0);
  });
});

describe("Rule 3: Shipping forensics & Biteship local fallback", () => {
  it("flags shipping discrepancy with explicit source metadata", () => {
    const tx = makeBaseTx({
      tracking_number: "SG-JNE-2026-001",
      billed_weight_gram: 3000,
      shipping_charged_idr: 36_000,
      evidence_image_url: "/demo/evidence-1.png",
    });
    const shippingComparisons: ShippingComparisonInput[] = [
      {
        tracking_number: "SG-JNE-2026-001",
        expected_shipping_idr: 20_000,
        actual_weight_gram: 1200,
        billed_weight_gram: 3000,
        source: "local_fallback",
        evidence_image_url: "/demo/evidence-1.png",
      },
    ];
    const result = runDeterministicAudit(
      [tx],
      DEFAULT_STORE_CONTEXT,
      shippingComparisons
    );
    const finding = result.findings.find(
      (f) => f.finding_type === "SHIPPING_DISCREPANCY"
    );
    expect(finding).toBeDefined();
    expect(finding?.expected_amount_idr).toBe(20_000);
    expect(finding?.actual_amount_idr).toBe(36_000);
    expect(finding?.discrepancy_idr).toBe(16_000);
    expect(finding?.details.source).toBe("local_fallback");
    expect(finding?.details.actual_weight_gram).toBe(1200);
    expect(result.summary.shipping_discrepancy_idr).toBe(16_000);
  });

  it("falls back to deterministic local courier rate when BITESHIP_API_KEY is absent", async () => {
    const prevKey = process.env.BITESHIP_API_KEY;
    delete process.env.BITESHIP_API_KEY;
    try {
      const rate = await checkBiteshipRate(
        "Bogor",
        "Jakarta Selatan",
        1200,
        "JNE"
      );
      expect(rate.source).toBe("local_fallback");
      expect(rate.billed_weight_kg).toBe(2);
      expect(Number.isInteger(rate.expected_shipping_idr)).toBe(true);
      expect(rate.expected_shipping_idr).toBeGreaterThan(0);
      expect(rate.expected_shipping_idr).toBeLessThan(36_000);
    } finally {
      if (prevKey !== undefined) process.env.BITESHIP_API_KEY = prevKey;
    }
  });

  it("falls back to local_fallback when Biteship HTTP request fails or times out", async () => {
    const prevKey = process.env.BITESHIP_API_KEY;
    process.env.BITESHIP_API_KEY = "test-biteship-key";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("AbortError: timeout after 4000ms"));
    try {
      const rate = await checkBiteshipRate("Bogor", "Bandung", 1000, "J&T");
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(rate.source).toBe("local_fallback");
      expect(rate.expected_shipping_idr).toBe(14_000);
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.BITESHIP_API_KEY;
      else process.env.BITESHIP_API_KEY = prevKey;
    }
  });

  it("returns biteship_live when Biteship responds with valid pricing", async () => {
    const prevKey = process.env.BITESHIP_API_KEY;
    process.env.BITESHIP_API_KEY = "test-biteship-key";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          pricing: [
            { courier_code: "jne", price: 24_000 },
            { courier_code: "jne", price: 18_500 },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    try {
      const rate = await checkBiteshipRate(
        "Bogor",
        "Jakarta Selatan",
        1200,
        "JNE"
      );
      expect(rate.source).toBe("biteship_live");
      expect(rate.expected_shipping_idr).toBe(18_500);
      expect(rate.billed_weight_kg).toBe(2);
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.BITESHIP_API_KEY;
      else process.env.BITESHIP_API_KEY = prevKey;
    }
  });

  it("extracts synthetic evidence metadata gracefully when GEMINI_API_KEY is absent", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const ev = await extractWeighingEvidence("/demo/evidence-1.png");
      expect(ev.source).toBe("synthetic_fallback");
      expect(ev.fallback_used).toBe(true);
      expect(ev.tracking_number).toBe("SG-JNE-2026-001");
      expect(ev.weight_gram).toBe(1200);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

describe("Rule 4: PMK 37/2025 Tax Threshold Radar (PPh 22 = 50 bps / 0.5%)", () => {
  it("classifies < Rp400.000.000 as SAFE with Rp0 PPh 22", () => {
    const radar = evaluateTaxThresholdRadar(350_000_000, 49_999_999);
    expect(radar.ytd_total_revenue_idr).toBe(399_999_999);
    expect(radar.tax_status).toBe("SAFE");
    expect(radar.estimated_pph22_idr).toBe(0);
  });

  it("classifies exact Rp400.000.000 boundary as APPROACHING_THRESHOLD", () => {
    const radar = evaluateTaxThresholdRadar(PMK37_APPROACHING_THRESHOLD_IDR, 0);
    expect(radar.tax_status).toBe("APPROACHING_THRESHOLD");
    expect(radar.estimated_pph22_idr).toBe(0);
  });

  it("classifies exact Rp500.000.000 boundary as APPROACHING_THRESHOLD with Rp0 PPh 22", () => {
    const radar = evaluateTaxThresholdRadar(460_000_000, 40_000_000);
    expect(radar.ytd_total_revenue_idr).toBe(PMK37_THRESHOLD_IDR);
    expect(radar.tax_status).toBe("APPROACHING_THRESHOLD");
    expect(radar.estimated_pph22_idr).toBe(0);
  });

  it("classifies Rp500.000.001 as EXCEEDED_THRESHOLD with floor integer PPh 22 (0.5% = 50 bps)", () => {
    const radar1 = evaluateTaxThresholdRadar(500_000_000, 1);
    expect(radar1.tax_status).toBe("EXCEEDED_THRESHOLD");
    expect(radar1.estimated_pph22_idr).toBe(0); // floor(1 * 50 / 10000) = 0

    const radar2 = evaluateTaxThresholdRadar(500_000_000, 200);
    expect(radar2.tax_status).toBe("EXCEEDED_THRESHOLD");
    expect(radar2.estimated_pph22_idr).toBe(1); // floor(200 * 50 / 10000) = 1

    const radar3 = evaluateTaxThresholdRadar(480_000_000, 40_000_000);
    expect(radar3.ytd_total_revenue_idr).toBe(520_000_000);
    expect(radar3.tax_status).toBe("EXCEEDED_THRESHOLD");
    expect(radar3.estimated_pph22_idr).toBe(100_000); // 0.5% of Rp20.000.000 = Rp100.000
  });
});

describe("Rule 5: SKU Margin Erosion & Rp500 ceiling rounding", () => {
  it("flags SKU below 1500 bps and recommends unit price rounded UP to next Rp500", () => {
    const tx = makeBaseTx({
      marketplace: "shopee",
      sku_code: "SKU-LOW-MARGIN",
      quantity: 10,
      gross_amount_idr: 1_000_000, // Rp100.000/unit
      cogs_idr: 840_000, // Rp84.000/unit
      admin_fee_idr: 40_000, // 400 bps
      shipping_charged_idr: 0,
    });
    const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
    expect(result.summary.eroded_sku_count).toBe(1);
    expect(result.skuRecommendations).toHaveLength(1);
    const rec = result.skuRecommendations[0]!;
    // margin = (1000000 - 840000 - 40000) / 1000000 = 1200 bps
    expect(rec.current_margin_bps).toBe(1200);
    // raw = ceil(84000 * 10000 / (10000 - 400 - 1500)) = ceil(840000000 / 8100) = 103704 -> Rp104.000
    expect(rec.recommended_price_idr % 500).toBe(0);
    expect(rec.recommended_price_idr).toBe(104_000);
    expect(rec.projected_margin_bps).toBeGreaterThanOrEqual(1500);
    expect(
      computeProjectedMarginBps(104_000, 84_000, 400, 0)
    ).toBe(rec.projected_margin_bps);

    const finding = result.findings.find(
      (f) => f.finding_type === "MARGIN_EROSION"
    );
    expect(finding).toBeDefined();
    expect(finding?.details.sku_code).toBe("SKU-LOW-MARGIN");
  });

  it("handles degenerate margin target divisor safely without throwing or NaN", () => {
    const storeContext: StoreContext = {
      ...DEFAULT_STORE_CONTEXT,
      target_margin_bps: 9500, // 9500 + 400 = 9900 (still valid)
    };
    const tx = makeBaseTx({
      sku_code: "SKU-HIGH-TARGET",
      quantity: 1,
      gross_amount_idr: 100_000,
      cogs_idr: 80_000,
      admin_fee_idr: 4_000,
    });
    const res1 = runDeterministicAudit([tx], storeContext, []);
    expect(res1.skuRecommendations[0]?.recommended_price_idr).toBeGreaterThan(0);
    expect(Number.isFinite(res1.skuRecommendations[0]?.recommended_price_idr)).toBe(true);

    // Extreme case: target_margin_bps = 9800 => 10000 - 400 - 9800 < 0
    const extremeContext: StoreContext = {
      ...DEFAULT_STORE_CONTEXT,
      target_margin_bps: 9800,
    };
    const res2 = runDeterministicAudit([tx], extremeContext, []);
    expect(Number.isInteger(res2.skuRecommendations[0]?.recommended_price_idr)).toBe(true);
    expect(res2.skuRecommendations[0]?.recommended_price_idr).toBeGreaterThan(0);
  });
});

describe("Standard demo bundle end-to-end deterministic audit", () => {
  it("hits Rp38M gross, Rp480M YTD (APPROACHING_THRESHOLD), >=3 eroded SKUs, and all finding types", () => {
    const shippingComparisons: ShippingComparisonInput[] = Object.values(
      SYNTHETIC_EVIDENCE_META
    ).map((meta) => {
      const rate = calculateLocalCourierRate(
        meta.origin_city,
        meta.destination_city,
        meta.actual_weight_gram,
        meta.courier
      );
      return {
        tracking_number: meta.tracking_number,
        expected_shipping_idr: rate.expected_shipping_idr,
        actual_weight_gram: meta.actual_weight_gram,
        billed_weight_gram: meta.billed_weight_gram,
        billed_weight_kg: rate.billed_weight_kg,
        source: rate.source,
        evidence_image_url: meta.url,
        vision_confidence: meta.confidence,
        vision_source: "synthetic_fallback",
      };
    });

    const result = runDeterministicAudit(
      STANDARD_DEMO_TRANSACTIONS,
      DEFAULT_STORE_CONTEXT,
      shippingComparisons
    );

    expect(result.summary.total_orders).toBe(25);
    expect(result.summary.gross_revenue_idr).toBe(38_000_000);
    expect(result.summary.ytd_prior_revenue_idr).toBe(442_000_000);
    expect(result.summary.ytd_total_revenue_idr).toBe(480_000_000);
    expect(result.summary.tax_status).toBe("APPROACHING_THRESHOLD");
    expect(result.summary.estimated_pph22_idr).toBe(0);
    expect(result.summary.eroded_sku_count).toBeGreaterThanOrEqual(3);

    const types = new Set(result.findings.map((f) => f.finding_type));
    expect(types.has("ADMIN_DISCOUNT_MISSING")).toBe(true);
    expect(types.has("COD_RETURN_OVERCHARGE")).toBe(true);
    expect(types.has("SHIPPING_DISCREPANCY")).toBe(true);
    expect(types.has("MARGIN_EROSION")).toBe(true);

    expect(result.summary.total_leakage_idr).toBe(
      result.summary.admin_discount_leakage_idr +
        result.summary.cod_return_leakage_idr +
        result.summary.shipping_discrepancy_idr
    );

    for (const rec of result.skuRecommendations) {
      expect(rec.recommended_price_idr % 500).toBe(0);
      expect(rec.projected_margin_bps).toBeGreaterThanOrEqual(
        DEFAULT_STORE_CONTEXT.target_margin_bps
      );
    }
  });
});

describe("Schema-Drift deterministic fallback mapper & missing COGS flag", () => {
  it("maps altered Indonesian SCHEMA_DRIFT_HEADERS deterministically and computes stable SHA-256 hash", () => {
    const hash1 = computeHeaderHash([...SCHEMA_DRIFT_HEADERS]);
    const hash2 = computeHeaderHash([...SCHEMA_DRIFT_HEADERS].reverse());
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(CANONICAL_HEADER_HASH);

    const mapping = inferSchemaMappingDeterministic([...SCHEMA_DRIFT_HEADERS]);
    expect(mapping.marketplace).toBe("Platform");
    expect(mapping.order_id).toBe("ID Orderan");
    expect(mapping.sku_code).toBe("Kode Produk");
    expect(mapping.gross_amount_idr).toBe("Omzet Bruto");
    expect(mapping.cogs_idr).toBe("Harga Pokok");
    expect(mapping.admin_fee_idr).toBe("Biaya Layanan Platform");
    expect(mapping.shipping_charged_idr).toBe("Potongan Ekspedisi");
    expect(mapping.net_payout_idr).toBe("Dana Cair Bersih");
    expect(mapping.is_cod_return).toBe("Status Retur COD");
    expect(mapping.tracking_number).toBe("No Resi");
    expect(mapping.courier).toBe("Kurir");
    expect(mapping.origin_city).toBe("Kota Asal");
    expect(mapping.destination_city).toBe("Kota Tujuan");
    expect(mapping.billed_weight_gram).toBe("Berat Ditagih (gr)");

    const txs = normalizeRowsToTransactions(
      SCHEMA_DRIFT_DEMO_ROWS,
      mapping,
      DEFAULT_STORE_CONTEXT,
      STANDARD_EVIDENCE_REFS
    );
    expect(txs).toHaveLength(SCHEMA_DRIFT_DEMO_ROWS.length);
    expect(txs[0]?.order_id).toBe("DRF-SHP-2026-01");
    expect(txs[0]?.gross_amount_idr).toBe(1_000_000);
    expect(txs[0]?.cogs_estimated).toBe(false);
    expect(txs[3]?.is_cod_return).toBe(true);
  });

  it("estimates missing/blank COGS using default_cogs_bps and sets cogs_estimated = true", () => {
    const headers = ["Platform", "ID Orderan", "Kode Produk", "Omzet Bruto", "Biaya Layanan Platform"];
    const mapping = inferSchemaMappingDeterministic(headers);
    const rows = [
      {
        Platform: "shopee",
        "ID Orderan": "NO-COGS-1",
        "Kode Produk": "SKU-NO-COGS",
        "Omzet Bruto": "Rp1.000.000",
        "Biaya Layanan Platform": "Rp40.000",
      },
    ];
    const storeContext: StoreContext = {
      ...DEFAULT_STORE_CONTEXT,
      default_cogs_bps: 6500,
    };
    const [tx] = normalizeRowsToTransactions(rows, mapping, storeContext, []);
    expect(tx?.cogs_idr).toBe(650_000);
    expect(tx?.cogs_estimated).toBe(true);
    expect(tx?.net_payout_idr).toBe(960_000);
  });

  it("formats custom target_margin_bps in MARGIN_EROSION regulation_ref", () => {
    expect(formatMarginErosionRef(1500)).toBe("Target Margin UMKM (Lantai 15%)");
    expect(formatMarginErosionRef(2000)).toBe("Target Margin UMKM (Lantai 20%)");
    expect(formatMarginErosionRef(1250)).toBe("Target Margin UMKM (Lantai 12,50%)");

    const customContext: StoreContext = {
      ...DEFAULT_STORE_CONTEXT,
      target_margin_bps: 2000,
    };
    const tx = makeBaseTx({
      sku_code: "SKU-CUSTOM-TARGET",
      gross_amount_idr: 100_000,
      cogs_idr: 80_000,
      admin_fee_idr: 4_000,
    });
    const res = runDeterministicAudit([tx], customContext, []);
    const marginFinding = res.findings.find(
      (f) => f.finding_type === "MARGIN_EROSION"
    );
    expect(marginFinding?.regulation_ref).toBe("Target Margin UMKM (Lantai 20%)");
  });

  it("persists and returns deterministic_fallback provenance (not ai_agent) when GEMINI_API_KEY is absent", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const queryMock = vi
      .fn()
      // Cache miss
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      // Insert deterministic fallback row
      .mockResolvedValueOnce({ rowCount: 1, rows: [] })
      // Subsequent lookup hit returning persisted row
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            canonical_mapping: { order_id: "ID Orderan" },
            created_by: "deterministic_fallback",
          },
        ],
      });

    const poolSpy = vi
      .spyOn(dbPool, "getPool")
      .mockReturnValue({ query: queryMock } as unknown as ReturnType<
        typeof dbPool.getPool
      >);

    try {
      const first = await lookupOrInferSchema([...SCHEMA_DRIFT_HEADERS], "mixed");
      expect(first.cacheHit).toBe(false);
      expect(first.fallbackUsed).toBe(true);
      expect(first.source).toBe("deterministic_fallback");
      // 5th parameter ($5) in INSERT schema_mappings must be 'deterministic_fallback'
      expect(queryMock.mock.calls[1]?.[1]?.[4]).toBe("deterministic_fallback");

      const second = await lookupOrInferSchema([...SCHEMA_DRIFT_HEADERS], "mixed");
      expect(second.cacheHit).toBe(true);
      expect(second.fallbackUsed).toBe(true);
      expect(second.source).toBe("deterministic_fallback");
    } finally {
      poolSpy.mockRestore();
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

describe("Issue #3: Independent IDR & SKU margin boundary matrix", () => {
  describe("roundUpToStep matrix (Rp500 ceiling & edge inputs)", () => {
    it.each([
      // [amountIdr, step, expected]
      [0, 500, 0],
      [1, 500, 500],
      [499, 500, 500],
      [500, 500, 500],
      [501, 500, 1_000],
      [-1, 500, 0], // ASSUMPTION: negative clamped to 0
      [-750, 500, 0], // ASSUMPTION: negative clamped to 0
      [500.9, 500, 500], // ASSUMPTION: fractional truncated before ceiling
      [501.1, 500, 1_000], // ASSUMPTION: fractional truncated before ceiling
      [1_000, 0, 1_000], // ASSUMPTION: step <= 0 clamped to 1
      [1_000, -100, 1_000], // ASSUMPTION: step <= 0 clamped to 1
      [1_000_000_001, 500, 1_000_000_500],
      // Safe-integer intermediate sum boundary: 9_007_199_254_740_492 + 499 === Number.MAX_SAFE_INTEGER
      [9_007_199_254_740_492, 500, 9_007_199_254_740_500],
      [9_007_199_254_740_498, 500, 9_007_199_254_740_500],
      // Not every value >= 9_007_199_254_740_499 is off by Rp500: this input rounds exactly to ...1_000
      [9_007_199_254_740_501, 500, 9_007_199_254_741_000],
    ])("roundUpToStep(%s, %s) === %s", (amountIdr, step, expected) => {
      expect(roundUpToStep(amountIdr, step)).toBe(expected);
    });

    // KNOWN DEFECT on main (src/lib/rules/audit-rules.ts, roundUpToStep):
    // With step = 500, `safeAmount + safeStep - 1` exceeds Number.MAX_SAFE_INTEGER
    // (9_007_199_254_740_991) starting at 9_007_199_254_740_493, so IEEE-754 overflow
    // *can* cause rounding errors. Two verified cases return 9_007_199_254_741_000 (+Rp500)
    // instead of the exact 9_007_199_254_740_500: 9_007_199_254_740_499 and
    // 9_007_199_254_740_500. Not all values >= 9_007_199_254_740_499 fail (for example,
    // 9_007_199_254_740_501 produces the exact 9_007_199_254_741_000 tested above).
    // Formula stays unchanged in #3; follow-up fix is needed (e.g. modulo/remainder or BigInt).
    it.fails(
      "keeps exact result for safe integer 1 Rupiah below Rp500 multiple near MAX_SAFE_INTEGER",
      () => {
        expect(Number.isSafeInteger(9_007_199_254_740_499)).toBe(true);
        expect(roundUpToStep(9_007_199_254_740_499, 500)).toBe(
          9_007_199_254_740_500
        );
      }
    );

    it.fails(
      "keeps exact result for safe integer divisible by 500 near MAX_SAFE_INTEGER",
      () => {
        expect(Number.isSafeInteger(9_007_199_254_740_500)).toBe(true);
        expect(9_007_199_254_740_500 % 500).toBe(0);
        expect(roundUpToStep(9_007_199_254_740_500, 500)).toBe(
          9_007_199_254_740_500
        );
      }
    );
  });

  describe("Rule 1 admin fee boundary matrix (±1, zero, negative, fractional, large)", () => {
    it.each([
      // [marketplace, gross, admin, expectedFound, expectedFee, expectedDiscrepancy]
      ["shopee", 0, 0, false, 0, 0],
      ["shopee", 0, 1, true, 0, 1],
      ["shopee", 24, 0, false, 0, 0],
      ["shopee", 25, 1, false, 1, 0],
      ["shopee", 25, 2, true, 1, 1],
      ["shopee", 26, 1, false, 1, 0],
      ["shopee", 99_999, 3_999, false, 3_999, 0],
      ["shopee", 99_999, 4_000, true, 3_999, 1],
      ["shopee", 1_000_000_000, 40_000_000, false, 40_000_000, 0],
      ["shopee", 1_000_000_000, 40_000_001, true, 40_000_000, 1],
      ["shopee", 1_000_000_000, 80_000_000, true, 40_000_000, 40_000_000],
      // ASSUMPTION: negative/fractional values are clamped/truncated
      ["shopee", -100_000, 5_000, true, 0, 5_000],
      ["shopee", 100_000, -5_000, false, 4_000, 0],
      ["shopee", 100_024.9, 4_001, true, 4_000, 1],
      ["tiktok_shop", 30, 0, false, 0, 0],
      ["tiktok_shop", 30, 1, true, 0, 1],
      ["tiktok_shop", 31, 1, false, 1, 0],
      ["tiktok_shop", 1_000, 32, false, 32, 0],
      ["tiktok_shop", 1_000, 33, true, 32, 1],
      ["tiktok_shop", 1_000_000_000, 32_500_000, false, 32_500_000, 0],
      ["tiktok_shop", 1_000_000_000, 65_000_000, true, 32_500_000, 32_500_000],
    ] as const)(
      "%s gross=%s admin=%s -> found=%s expected=%s diff=%s",
      (marketplace, gross, admin, expectedFound, expectedFee, expectedDiscrepancy) => {
        const tx = makeBaseTx({
          marketplace,
          gross_amount_idr: gross,
          admin_fee_idr: admin,
          cogs_idr: 0,
        });
        const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
        const finding = result.findings.find(
          (f) => f.finding_type === "ADMIN_DISCOUNT_MISSING"
        );
        expect(Boolean(finding)).toBe(expectedFound);
        if (expectedFound) {
          expect(finding?.expected_amount_idr).toBe(expectedFee);
          expect(finding?.discrepancy_idr).toBe(expectedDiscrepancy);
          expect(result.summary.admin_discount_leakage_idr).toBe(
            expectedDiscrepancy
          );
        } else {
          expect(result.summary.admin_discount_leakage_idr).toBe(0);
        }
      }
    );
  });

  describe("Rule 2 COD return matrix & gross revenue assumption", () => {
    it.each([
      // [adminFee, shipping, expectedFound, expectedActual]
      [0, 0, false, 0],
      [1, 0, true, 1],
      [0, 1, true, 1],
      [50_000, 0, true, 50_000],
      [0, 18_000, true, 18_000],
      [-10_000, 15_000, true, 15_000], // ASSUMPTION: negative clamped to 0
      [12_500.9, 9_500.9, true, 22_000], // ASSUMPTION: fractional truncated
    ])(
      "COD return admin=%s shipping=%s -> found=%s actual=%s",
      (adminFee, shipping, expectedFound, expectedActual) => {
        const tx = makeBaseTx({
          is_cod_return: true,
          gross_amount_idr: 500_000,
          admin_fee_idr: adminFee,
          shipping_charged_idr: shipping,
        });
        const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, []);
        const codFindings = result.findings.filter(
          (f) => f.finding_type === "COD_RETURN_OVERCHARGE"
        );
        expect(codFindings.length === 1).toBe(expectedFound);
        if (expectedFound) {
          expect(codFindings[0]?.expected_amount_idr).toBe(0);
          expect(codFindings[0]?.actual_amount_idr).toBe(expectedActual);
          expect(codFindings[0]?.discrepancy_idr).toBe(expectedActual);
        }
        // ASSUMPTION (#3): COD return still adds to gross_revenue_idr & PMK 37/2025 YTD total
        expect(result.summary.gross_revenue_idr).toBe(500_000);
        expect(result.summary.ytd_total_revenue_idr).toBe(
          DEFAULT_STORE_CONTEXT.ytd_prior_revenue_idr + 500_000
        );
        // COD return skips Rules 1, 3, and 5
        expect(
          result.findings.filter((f) => f.finding_type !== "COD_RETURN_OVERCHARGE")
        ).toHaveLength(0);
        expect(result.summary.eroded_sku_count).toBe(0);
      }
    );
  });

  describe("Rule 3 shipping boundary matrix & duplicate comparison keys", () => {
    it.each([
      // [shippingCharged, expectedShipping, expectedFound, expectedDiscrepancy]
      [19_999, 20_000, false, 0],
      [20_000, 20_000, false, 0],
      [20_001, 20_000, true, 1],
      [1, 0, true, 1],
      [1, -5_000, true, 1], // ASSUMPTION: negative expected shipping clamped to 0
    ])(
      "shipping charged=%s expected=%s -> found=%s diff=%s",
      (shippingCharged, expectedShipping, expectedFound, expectedDiscrepancy) => {
        const tx = makeBaseTx({
          tracking_number: "TRK-BND",
          shipping_charged_idr: shippingCharged,
        });
        const comp: ShippingComparisonInput = {
          tracking_number: "TRK-BND",
          expected_shipping_idr: expectedShipping,
          actual_weight_gram: 1000,
          source: "local_fallback",
        };
        const result = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, [comp]);
        const finding = result.findings.find(
          (f) => f.finding_type === "SHIPPING_DISCREPANCY"
        );
        expect(Boolean(finding)).toBe(expectedFound);
        if (expectedFound) {
          expect(finding?.discrepancy_idr).toBe(expectedDiscrepancy);
          expect(result.summary.shipping_discrepancy_idr).toBe(
            expectedDiscrepancy
          );
        }
      }
    );

    it("prefers transaction_id match over tracking_number and overwrites duplicate tracking keys", () => {
      const tx: AuditTransactionRow = {
        ...makeBaseTx({
          tracking_number: "TRK-DUP",
          shipping_charged_idr: 30_000,
        }),
        id: "tx-priority-1",
      };
      const comps: ShippingComparisonInput[] = [
        {
          tracking_number: "TRK-DUP",
          expected_shipping_idr: 10_000,
          actual_weight_gram: 1000,
          source: "local_fallback",
        },
        {
          // ASSUMPTION (#3): later duplicate tracking_number overwrites earlier entry
          tracking_number: "TRK-DUP",
          expected_shipping_idr: 25_000,
          actual_weight_gram: 1000,
          source: "local_fallback",
        },
        {
          transaction_id: "tx-priority-1",
          expected_shipping_idr: 18_000,
          actual_weight_gram: 1000,
          source: "biteship_live",
        },
      ];
      const byPriority = runDeterministicAudit([tx], DEFAULT_STORE_CONTEXT, comps);
      const priorityFinding = byPriority.findings.find(
        (f) => f.finding_type === "SHIPPING_DISCREPANCY"
      );
      expect(priorityFinding?.expected_amount_idr).toBe(18_000);
      expect(priorityFinding?.discrepancy_idr).toBe(12_000);
      expect(priorityFinding?.details.source).toBe("biteship_live");

      const byDuplicate = runDeterministicAudit(
        [tx],
        DEFAULT_STORE_CONTEXT,
        comps.slice(0, 2)
      );
      const dupFinding = byDuplicate.findings.find(
        (f) => f.finding_type === "SHIPPING_DISCREPANCY"
      );
      expect(dupFinding?.expected_amount_idr).toBe(25_000);
      expect(dupFinding?.discrepancy_idr).toBe(5_000);
    });
  });

  describe("Rule 4 PMK 37/2025 full threshold matrix", () => {
    it.each([
      // [ytdPrior, batchGross, expectedTotal, expectedStatus, expectedPph22]
      [0, 0, 0, "SAFE", 0],
      [-100, 50, 50, "SAFE", 0], // ASSUMPTION: negative clamped to 0
      [100, -50, 100, "SAFE", 0], // ASSUMPTION: negative clamped to 0
      [399_999_999.9, 0.9, 399_999_999, "SAFE", 0], // ASSUMPTION: fractional truncated
      [399_999_999, 0, 399_999_999, "SAFE", 0],
      [400_000_000, 0, 400_000_000, "APPROACHING_THRESHOLD", 0],
      [400_000_000, 1, 400_000_001, "APPROACHING_THRESHOLD", 0],
      [499_999_999, 0, 499_999_999, "APPROACHING_THRESHOLD", 0],
      [500_000_000, 0, 500_000_000, "APPROACHING_THRESHOLD", 0],
      [500_000_000, 1, 500_000_001, "EXCEEDED_THRESHOLD", 0],
      [500_000_000, 199, 500_000_199, "EXCEEDED_THRESHOLD", 0],
      [500_000_000, 200, 500_000_200, "EXCEEDED_THRESHOLD", 1],
      [500_000_000, 399, 500_000_399, "EXCEEDED_THRESHOLD", 1],
      [500_000_000, 400, 500_000_400, "EXCEEDED_THRESHOLD", 2],
      [1_000_000_000, 500_000_000, 1_500_000_000, "EXCEEDED_THRESHOLD", 5_000_000],
      [
        100_000_000_000,
        200_000_000_000,
        300_000_000_000,
        "EXCEEDED_THRESHOLD",
        1_497_500_000,
      ],
    ] as const)(
      "prior=%s batch=%s -> total=%s status=%s pph22=%s",
      (prior, batchGross, expectedTotal, expectedStatus, expectedPph22) => {
        const radar = evaluateTaxThresholdRadar(prior, batchGross);
        expect(radar.ytd_total_revenue_idr).toBe(expectedTotal);
        expect(radar.tax_status).toBe(expectedStatus);
        expect(radar.estimated_pph22_idr).toBe(expectedPph22);
      }
    );
  });

  describe("Rule 5 margin, pricing recommendation & SKU ambiguity matrix", () => {
    it.each([
      // [unitPrice, unitCogs, adminBps, unitShipping, expectedMarginBps]
      [0, 50_000, 400, 0, 0], // ASSUMPTION: price <= 0 returns 0
      [-100_000, 50_000, 400, 0, 0],
      [100_000, 81_000, 400, 0, 1_500],
      [100_000, 81_001, 400, 0, 1_499],
      [100_000, 80_999, 400, 0, 1_500],
      [100_000, 80_990, 400, 0, 1_501],
      [100_000, 100_000, 400, 0, -400],
      [100_000, 96_000, 400, 0, 0],
      [100_000, 0, 400, 0, 9_600],
      [100_000, 70_000, 400, 11_000, 1_500],
      [100_000, 70_000, 400, 11_001, 1_499],
      [100_000, 70_000.9, 400, 11_000.9, 1_500], // ASSUMPTION: fractional truncated
    ])(
      "computeProjectedMarginBps(%s, %s, %s, %s) === %s",
      (price, cogs, adminBps, shipping, expected) => {
        expect(computeProjectedMarginBps(price, cogs, adminBps, shipping)).toBe(
          expected
        );
      }
    );

    it.each([
      // [unitCogs, adminBps, unitShipping, targetMarginBps, expectedPrice]
      [0, 400, 0, 1_500, 500], // ASSUMPTION: minimum Rp500
      [-50_000, 400, 0, 1_500, 500], // ASSUMPTION: negative clamped to 0
      [84_000, 400, 0, 1_500, 104_000],
      [81_000, 400, 0, 1_500, 100_000],
      [50_000, 400, 10_000, 1_500, 74_500],
      [50_000, 400, 0, 9_600, 100_000], // divisor = 0 fallback
      [50_000, 400, 0, 9_700, 100_000], // divisor < 0 fallback
      [50_001, 400, 0, 9_600, 100_500], // divisor = 0 rounded up to Rp500
      [0, 400, 0, 9_800, 500], // divisor < 0 + zero cost
    ])(
      "computeRecommendedUnitPriceIdr(%s, %s, %s, %s) === %s",
      (cogs, adminBps, shipping, targetBps, expectedPrice) => {
        const price = computeRecommendedUnitPriceIdr(
          cogs,
          adminBps,
          shipping,
          targetBps
        );
        expect(price).toBe(expectedPrice);
        expect(price % 500).toBe(0);
      }
    );

    it("enforces exact 1500 bps target boundary (±1 bps), zero-cost confidence, zero-gross skip, and quantity clamp", () => {
      const atTarget = makeBaseTx({
        sku_code: "SKU-EXACT-1500",
        gross_amount_idr: 100_000,
        cogs_idr: 81_000,
        admin_fee_idr: 4_000,
        shipping_charged_idr: 0,
      });
      const belowTarget = makeBaseTx({
        order_id: "ORD-BELOW",
        sku_code: "SKU-1499",
        gross_amount_idr: 100_000,
        cogs_idr: 81_001,
        admin_fee_idr: 4_000,
        shipping_charged_idr: 0,
      });
      const negativeMargin = makeBaseTx({
        order_id: "ORD-NEG-MARGIN",
        sku_code: "SKU-NEG",
        gross_amount_idr: 100_000,
        cogs_idr: 120_000,
        admin_fee_idr: 4_000,
        shipping_charged_idr: 10_000,
        quantity: 0, // ASSUMPTION: quantity < 1 clamped to 1
      });
      const zeroGross = makeBaseTx({
        order_id: "ORD-ZERO-GROSS",
        sku_code: "SKU-FREE-SAMPLE",
        gross_amount_idr: 0,
        cogs_idr: 50_000,
        admin_fee_idr: 0,
        shipping_charged_idr: 10_000,
      });
      const zeroCogsEstimated = makeBaseTx({
        order_id: "ORD-ZERO-COGS-EST",
        sku_code: "SKU-ZERO-COGS-EST",
        gross_amount_idr: 100_000,
        cogs_idr: 0,
        cogs_estimated: true,
        admin_fee_idr: 4_000,
        shipping_charged_idr: 90_000,
      });
      const zeroCogsKnown = makeBaseTx({
        order_id: "ORD-ZERO-COGS-KNOWN",
        sku_code: "SKU-ZERO-COGS-KNOWN",
        gross_amount_idr: 100_000,
        cogs_idr: 0,
        cogs_estimated: false,
        admin_fee_idr: 4_000,
        shipping_charged_idr: 90_000,
      });

      const result = runDeterministicAudit(
        [
          atTarget,
          belowTarget,
          negativeMargin,
          zeroGross,
          zeroCogsEstimated,
          zeroCogsKnown,
        ],
        DEFAULT_STORE_CONTEXT,
        []
      );

      const erodedSkus = result.skuRecommendations.map((r) => r.sku_code);
      expect(erodedSkus).not.toContain("SKU-EXACT-1500");
      expect(erodedSkus).not.toContain("SKU-FREE-SAMPLE"); // ASSUMPTION: gross <= 0 skipped
      expect(erodedSkus).toContain("SKU-1499");
      expect(erodedSkus).toContain("SKU-NEG");

      const negRec = result.skuRecommendations.find((r) => r.sku_code === "SKU-NEG");
      expect(negRec?.current_margin_bps).toBe(-3_400);
      expect(negRec?.total_quantity).toBe(1);

      const estFinding = result.findings.find(
        (f) =>
          f.finding_type === "MARGIN_EROSION" &&
          f.details.sku_code === "SKU-ZERO-COGS-EST"
      );
      const knownFinding = result.findings.find(
        (f) =>
          f.finding_type === "MARGIN_EROSION" &&
          f.details.sku_code === "SKU-ZERO-COGS-KNOWN"
      );
      expect(estFinding?.confidence_score).toBe(0.85);
      expect(knownFinding?.confidence_score).toBe(1.0);
    });

    it("documents duplicate order_id summing and ambiguous cross-marketplace SKU grouping", () => {
      const dupOrder = makeBaseTx({
        order_id: "ORD-DUP-001",
        sku_code: "SKU-DUP",
        gross_amount_idr: 100_000,
        cogs_idr: 50_000,
        admin_fee_idr: 8_000,
      });
      const dupResult = runDeterministicAudit(
        [dupOrder, { ...dupOrder }],
        DEFAULT_STORE_CONTEXT,
        []
      );
      // ASSUMPTION (#3): no deduplication by order_id
      expect(dupResult.summary.total_orders).toBe(2);
      expect(dupResult.summary.gross_revenue_idr).toBe(200_000);
      expect(dupResult.summary.admin_discount_leakage_idr).toBe(8_000);

      const shopeeRow = makeBaseTx({
        order_id: "ORD-CROSS-1",
        marketplace: "shopee",
        sku_code: "SKU-SHARED",
        quantity: 1,
        gross_amount_idr: 100_000,
        cogs_idr: 90_000,
        admin_fee_idr: 4_000,
        shipping_charged_idr: 0,
      });
      const tiktokRow = makeBaseTx({
        order_id: "ORD-CROSS-2",
        marketplace: "tiktok_shop",
        sku_code: "SKU-SHARED",
        quantity: 1,
        gross_amount_idr: 100_000,
        cogs_idr: 90_000,
        admin_fee_idr: 3_250,
        shipping_charged_idr: 0,
      });
      const crossResult = runDeterministicAudit(
        [shopeeRow, tiktokRow],
        DEFAULT_STORE_CONTEXT,
        []
      );
      expect(crossResult.skuRecommendations).toHaveLength(1);
      const sharedRec = crossResult.skuRecommendations[0]!;
      // ASSUMPTION (#3): first marketplace wins while expected admin bps is weighted
      expect(sharedRec.marketplace).toBe("shopee");
      expect(sharedRec.total_quantity).toBe(2);
      expect(sharedRec.avg_admin_bps).toBe(363); // ceil((100k*400 + 100k*325) / 200k)
      expect(sharedRec.current_margin_bps).toBe(637); // floor(12750 * 10000 / 200000)
      expect(sharedRec.recommended_price_idr).toBe(111_000);
      expect(sharedRec.projected_margin_bps).toBe(1_528);
    });
  });

  describe("Non-finite input gap documentation", () => {
    it("documents that NaN bypasses Math.trunc/Math.max clamping in pure functions", () => {
      // ASSUMPTION (#3): callers must validate via Zod before calling pure helpers;
      // NaN is not currently rejected or converted inside audit-rules.ts.
      const radar = evaluateTaxThresholdRadar(Number.NaN, 100_000);
      expect(Number.isNaN(radar.ytd_total_revenue_idr)).toBe(true);
    });
  });
});
