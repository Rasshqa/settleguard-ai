import { describe, expect, it } from "vitest";
import {
  DEFAULT_TARGET_MARGIN_BPS,
  PMK37_APPROACHING_THRESHOLD_IDR,
  PMK37_PPH22_BPS,
  PMK37_THRESHOLD_IDR,
  PRICE_ROUNDING_STEP_IDR,
  SHOPEE_BASE_ADMIN_BPS,
  SHOPEE_DISCOUNTED_ADMIN_BPS,
  TIKTOK_BASE_ADMIN_BPS,
  TIKTOK_DISCOUNTED_ADMIN_BPS,
  evaluateTaxThresholdRadar,
  getDiscountedAdminBps,
  roundUpToStep,
} from "@/lib/rules/audit-rules";
import {
  getRuleMetadata,
  listRuleMetadata,
  RULE_SET_VERSION,
} from "@/lib/rules/rule-metadata";

const PMK37_MARKETPLACE_PRESS_RELEASE_URL =
  "https://pajak.go.id/id/siaran-pers/pemungutan-pph-pasal-22-melalui-marketplace-mulai-dilaksanakan-1-oktober-2026";

describe("rule-metadata static contract & regulatory sources (#7 / §4.2)", () => {
  it("lists all five deterministic rules marked as simulation with version tags and pending #8 integration", () => {
    const rules = listRuleMetadata();
    expect(rules).toHaveLength(5);
    expect(RULE_SET_VERSION).toBe("2026.12-sim");

    for (const rule of rules) {
      expect(rule.isSimulation).toBe(true);
      expect(rule.version).toMatch(/^\d+\.\d+\.\d+-sim$/);
      expect(rule.simulationCaveats.length).toBeGreaterThan(0);
      // Integrasi metadata ke AuditFinding tetap di luar cakupan #7 (menunggu Issue #8).
      expect(rule.findingIntegrationStatus).toBe("PENDING_ISSUE_8");
    }
  });

  it("keeps authoritative source links and separates PMK 37/2025 effective date from marketplace collection start date", () => {
    const r1 = getRuleMetadata("RULE_1_ADMIN_DISCOUNT");
    expect(r1.hasAuthoritativeBase).toBe(true);
    expect(r1.verificationStatus).toBe("SIMULATED_PARTIAL");
    expect(r1.enactedDate).toBe("2026-06-15");
    expect(r1.effectiveDate).toBe("2026-12-17");
    expect(r1.marketplaceCollectionStartDate).toBeNull();
    expect(r1.officialSourceUrls.some((u) => u.includes("peraturan.go.id"))).toBe(true);
    expect(r1.collectionExemptionConditions.length).toBeGreaterThan(0);
    expect(r1.objectExemptions.length).toBeGreaterThan(0);
    expect(r1.calculationBaseExclusions.length).toBeGreaterThan(0);

    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");
    expect(r4.hasAuthoritativeBase).toBe(true);
    expect(r4.verificationStatus).toBe("VERIFIED_BASE_SIMULATED_LOGIC");
    expect(r4.enactedDate).toBe("2025-06-11");
    expect(r4.effectiveDate).toBe("2025-07-14");
    expect(r4.marketplaceDesignationDate).toBe("2026-09-24");
    expect(r4.marketplaceCollectionStartDate).toBe("2026-10-01");
    expect(r4.marketplaceCollectionStartDate).not.toBe(r4.effectiveDate);
    expect(r4.officialSourceUrls).toContain(
      "https://www.pajak.go.id/id/peraturan/QZdnBJmdY4-37-tahun-2025"
    );
    expect(r4.officialSourceUrls.some((u) => u.includes("jdih.kemenkeu.go.id"))).toBe(true);
    expect(r4.officialSourceUrls).toContain(PMK37_MARKETPLACE_PRESS_RELEASE_URL);
    expect(r4.designatedMarketplaceCollectors).toEqual([
      "PT Shopee International Indonesia",
      "PT Global Digital Niaga Tbk",
      "PT Tokopedia",
      "PT Ecart Webportal Indonesia",
    ]);
    expect(r4.marketplaceCoverageNote).toContain(
      "Tidak semua marketplace otomatis tercakup"
    );
  });

  it("separates PMK 37/2025 exemption conditions, object exemptions, and calculation base exclusions", () => {
    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");

    // Syarat pengecualian omzet WP OP (bukan pengecualian otomatis tanpa surat)
    expect(
      r4.collectionExemptionConditions.some((c) => c.includes("Orang Pribadi"))
    ).toBe(true);
    expect(
      r4.collectionExemptionConditions.some((c) =>
        c.includes("Pasal 6 ayat (2)")
      )
    ).toBe(true);
    // Pastikan tidak lagi mencampur PPN/PPnBM atau pulsa/emas ke syarat surat
    expect(
      r4.collectionExemptionConditions.some(
        (c) => c.includes("PPN") || c.includes("pulsa")
      )
    ).toBe(false);

    // Pengecualian objek / transaksi (Pasal 10 ayat (1) huruf b-f)
    expect(r4.objectExemptions.some((e) => e.includes("SKB"))).toBe(true);
    expect(r4.objectExemptions.some((e) => e.includes("pulsa"))).toBe(true);
    expect(r4.objectExemptions.some((e) => e.includes("emas"))).toBe(true);
    expect(r4.objectExemptions.some((e) => e.includes("tanah"))).toBe(true);

    // Pengurang dasar penghitungan (Pasal 8 ayat (1))
    expect(r4.calculationBaseExclusions.some((e) => e.includes("PPN"))).toBe(true);
    expect(r4.calculationBaseExclusions.some((e) => e.includes("PPnBM"))).toBe(true);

    // Arah kondisi surat pernyataan (tersedia vs absen)
    const semantics = r4.statementConditionSemantics;
    expect(semantics).not.toBeNull();
    expect(semantics?.whenStatementSubmitted).toContain("TIDAK melakukan pemungutan");
    expect(semantics?.whenStatementMissing).toContain("wajib dipungut");
    expect(semantics?.whenThresholdExceeded).toContain("awal bulan berikutnya");
    expect(semantics?.underlyingTaxLiabilityNote).toContain("tetap terutang PPh");
  });

  it("tracks platform policy URLs, dates, verification status, and caveats for Rule 2 without fabricating legal bases", () => {
    const r2 = getRuleMetadata("RULE_2_COD_RETURN");
    expect(r2.hasAuthoritativeBase).toBe(false);
    expect(r2.officialSourceUrls).toEqual([]);
    expect(r2.enactedDate).toBeNull();
    expect(r2.effectiveDate).toBeNull();
    expect(r2.marketplaceCollectionStartDate).toBeNull();
    expect(r2.platformPolicySources.length).toBeGreaterThanOrEqual(4);

    for (const source of r2.platformPolicySources) {
      expect(source.url).toMatch(/^https:\/\//);
      expect(source.accessedDate).toBe("2026-12-31");
      expect(source.periodOrScope.length).toBeGreaterThan(0);
      expect(source.verificationNote.length).toBeGreaterThan(0);
    }

    // Sumber yang belum dapat diverifikasi isinya wajib tetap ditandai verified=false
    const unverifiedShopee = r2.platformPolicySources.find((s) =>
      s.url.includes("seller.shopee.co.id/edu/article/15309")
    );
    expect(unverifiedShopee?.verified).toBe(false);

    // Kebijakan TikTok Shop yang membantah asumsi universal admin Rp0 tercatat dengan tanggal versi
    const tiktokDynamicFee = r2.platformPolicySources.find((s) =>
      s.url.includes("knowledge_id=6385751723132688")
    );
    expect(tiktokDynamicFee?.verified).toBe(true);
    expect(tiktokDynamicFee?.versionDate).toBe("2026-09-16");
    expect(tiktokDynamicFee?.periodOrScope).toContain("tidak dikembalikan");
  });

  it("never fabricates legal dates or official URLs for non-statutory rules", () => {
    for (const id of [
      "RULE_2_COD_RETURN",
      "RULE_3_SHIPPING_FORENSICS",
      "RULE_5_MARGIN_EROSION",
    ] as const) {
      const rule = getRuleMetadata(id);
      expect(rule.hasAuthoritativeBase).toBe(false);
      expect(rule.officialSourceUrls).toEqual([]);
      expect(rule.enactedDate).toBeNull();
      expect(rule.effectiveDate).toBeNull();
      expect(rule.marketplaceCollectionStartDate).toBeNull();
      expect(rule.marketplaceDesignationDate).toBeNull();
      expect(rule.designatedMarketplaceCollectors).toEqual([]);
      expect(rule.marketplaceCoverageNote).toBeNull();
    }
  });

  it("mirrors audit-rules.ts constants without drifting parameters", () => {
    expect(getRuleMetadata("RULE_1_ADMIN_DISCOUNT").parameters).toEqual({
      shopee_base_admin_bps: SHOPEE_BASE_ADMIN_BPS,
      shopee_discounted_admin_bps: SHOPEE_DISCOUNTED_ADMIN_BPS,
      tiktok_base_admin_bps: TIKTOK_BASE_ADMIN_BPS,
      tiktok_discounted_admin_bps: TIKTOK_DISCOUNTED_ADMIN_BPS,
    });

    expect(getRuleMetadata("RULE_4_PMK37_TAX_RADAR").parameters).toEqual({
      approaching_threshold_idr: PMK37_APPROACHING_THRESHOLD_IDR,
      threshold_idr: PMK37_THRESHOLD_IDR,
      pph22_bps: PMK37_PPH22_BPS,
    });

    expect(getRuleMetadata("RULE_5_MARGIN_EROSION").parameters).toEqual({
      default_target_margin_bps: DEFAULT_TARGET_MARGIN_BPS,
      price_rounding_step_idr: PRICE_ROUNDING_STEP_IDR,
    });
  });
});

describe("declarative policy fixtures — metadata contract only, NOT live statement evaluation (#7)", () => {
  it("documents same-revenue PMK 37/2025 statement-present vs statement-absent expectations while confirming current simulation ignores statement status", () => {
    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");

    // Fixture deklaratif (bukan tes perhitungan status surat pada audit-rules.ts):
    // keduanya memiliki omzet sama persis (Rp450.000.000 <= Rp500.000.000),
    // namun hanya berbeda status surat pernyataan Pasal 6 ayat (2).
    const sameRevenueFixtures = [
      {
        ruleVersion: r4.version,
        taxpayerType: "INDIVIDUAL",
        ytdPriorIdr: 400_000_000,
        batchGrossIdr: 50_000_000,
        statementSubmitted: true,
        expectedCollectionRule: r4.statementConditionSemantics?.whenStatementSubmitted,
        expectedPlatformCollectsPph22: false,
      },
      {
        ruleVersion: r4.version,
        taxpayerType: "INDIVIDUAL",
        ytdPriorIdr: 400_000_000,
        batchGrossIdr: 50_000_000,
        statementSubmitted: false,
        expectedCollectionRule: r4.statementConditionSemantics?.whenStatementMissing,
        expectedPlatformCollectsPph22: true,
      },
    ] as const;

    // Arah kebijakan pada metadata berbeda tergantung status surat.
    expect(sameRevenueFixtures[0].expectedPlatformCollectsPph22).toBe(false);
    expect(sameRevenueFixtures[1].expectedPlatformCollectsPph22).toBe(true);
    expect(sameRevenueFixtures[0].expectedCollectionRule).toContain(
      "Pasal 10 ayat (1) huruf a"
    );
    expect(sameRevenueFixtures[1].expectedCollectionRule).toContain(
      "Pasal 7 ayat (1)–(2)"
    );

    // Keterbatasan simulasi saat ini: evaluateTaxThresholdRadar belum menerima
    // status surat pernyataan, jenis WP, SKB, atau pemisahan PPN/PPnBM sehingga
    // kedua fixture menghasilkan keluaran numerik yang sama.
    const radarOutputs = sameRevenueFixtures.map((fixture) => {
      expect(fixture.ruleVersion).toBe("1.0.0-sim");
      return evaluateTaxThresholdRadar(
        fixture.ytdPriorIdr,
        fixture.batchGrossIdr
      );
    });
    expect(radarOutputs[0]).toEqual(radarOutputs[1]);
    expect(radarOutputs[0]).toMatchObject({
      ytd_total_revenue_idr: 450_000_000,
      tax_status: "APPROACHING_THRESHOLD",
      estimated_pph22_idr: 0,
    });
  });
});

describe("live calculation checks against audit-rules.ts simulation (#7)", () => {
  it("evaluates concrete versioned boundaries for discounts, PMK 37/2025 radar, and Rp500 rounding", () => {
    const r1 = getRuleMetadata("RULE_1_ADMIN_DISCOUNT");
    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");
    const r5 = getRuleMetadata("RULE_5_MARGIN_EROSION");

    // Rule 1 v1.0.0-sim demo discount parameters
    expect(r1.version).toBe("1.0.0-sim");
    expect(getDiscountedAdminBps("shopee")).toBe(
      r1.parameters.shopee_discounted_admin_bps
    );
    expect(getDiscountedAdminBps("tiktok_shop")).toBe(
      r1.parameters.tiktok_discounted_admin_bps
    );

    // Rule 4 v1.0.0-sim threshold boundaries (±1 & first Rp1 of PPh 22)
    expect(r4.version).toBe("1.0.0-sim");
    expect(evaluateTaxThresholdRadar(399_999_999, 0)).toMatchObject({
      tax_status: "SAFE",
      estimated_pph22_idr: 0,
    });
    expect(evaluateTaxThresholdRadar(400_000_000, 0)).toMatchObject({
      tax_status: "APPROACHING_THRESHOLD",
      estimated_pph22_idr: 0,
    });
    expect(evaluateTaxThresholdRadar(500_000_000, 0)).toMatchObject({
      tax_status: "APPROACHING_THRESHOLD",
      estimated_pph22_idr: 0,
    });
    expect(evaluateTaxThresholdRadar(500_000_000, 200)).toMatchObject({
      tax_status: "EXCEEDED_THRESHOLD",
      estimated_pph22_idr: 1,
    });

    // Rule 5 v1.0.0-sim rounding policy boundary
    expect(r5.version).toBe("1.0.0-sim");
    expect(roundUpToStep(500, r5.parameters.price_rounding_step_idr)).toBe(500);
    expect(roundUpToStep(501, r5.parameters.price_rounding_step_idr)).toBe(1_000);
  });
});
