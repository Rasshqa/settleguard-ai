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
  evaluateTaxThresholdRadar,
  formatMarginErosionRef,
  runDeterministicAudit,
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
