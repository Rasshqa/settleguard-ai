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

describe("rule-metadata traceability contract (#7 / §4.2)", () => {
  it("lists all five deterministic rules marked as simulation with version tags and pending #8 integration", () => {
    const rules = listRuleMetadata();
    expect(rules).toHaveLength(5);
    expect(RULE_SET_VERSION).toBe("2026.12-sim");

    for (const rule of rules) {
      expect(rule.isSimulation).toBe(true);
      expect(rule.version).toMatch(/^\d+\.\d+\.\d+-sim$/);
      expect(rule.simulationCaveats.length).toBeGreaterThan(0);
      // Integrasi metadata ke AuditFinding masih menunggu Issue #8.
      expect(rule.findingIntegrationStatus).toBe("PENDING_ISSUE_8");
    }
  });

  it("keeps authoritative source links and dates for rules with legal bases", () => {
    const r1 = getRuleMetadata("RULE_1_ADMIN_DISCOUNT");
    expect(r1.hasAuthoritativeBase).toBe(true);
    expect(r1.verificationStatus).toBe("SIMULATED_PARTIAL");
    expect(r1.enactedDate).toBe("2026-06-15");
    expect(r1.effectiveDate).toBe("2026-12-17");
    expect(r1.officialSourceUrls.some((u) => u.includes("peraturan.go.id"))).toBe(true);
    expect(r1.collectionExemptionConditions.length).toBeGreaterThan(0);
    expect(r1.objectExemptions.length).toBeGreaterThan(0);
    expect(r1.calculationBaseExclusions.length).toBeGreaterThan(0);

    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");
    expect(r4.hasAuthoritativeBase).toBe(true);
    expect(r4.verificationStatus).toBe("VERIFIED_BASE_SIMULATED_LOGIC");
    expect(r4.enactedDate).toBe("2025-06-11");
    expect(r4.effectiveDate).toBe("2025-07-14");
    expect(r4.officialSourceUrls).toContain(
      "https://www.pajak.go.id/id/peraturan/QZdnBJmdY4-37-tahun-2025"
    );
    expect(r4.officialSourceUrls.some((u) => u.includes("jdih.kemenkeu.go.id"))).toBe(true);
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

  it("documents same-revenue PMK 37/2025 statement-present vs statement-absent fixtures without changing radar formula", () => {
    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");

    // Fixture sintetis pada omzet yang sama persis (Rp450.000.000 <= Rp500.000.000)
    // untuk menegaskan perbedaan arah kondisi surat pernyataan Pasal 6 ayat (2)
    // sementara fungsi simulasi evaluateTaxThresholdRadar belum menerima status surat.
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

    for (const fixture of sameRevenueFixtures) {
      expect(fixture.ruleVersion).toBe("1.0.0-sim");
      const radar = evaluateTaxThresholdRadar(
        fixture.ytdPriorIdr,
        fixture.batchGrossIdr
      );
      expect(radar.ytd_total_revenue_idr).toBe(450_000_000);
      expect(radar.tax_status).toBe("APPROACHING_THRESHOLD");
      expect(radar.estimated_pph22_idr).toBe(0);
    }

    expect(sameRevenueFixtures[0].expectedPlatformCollectsPph22).toBe(false);
    expect(sameRevenueFixtures[1].expectedPlatformCollectsPph22).toBe(true);
    expect(sameRevenueFixtures[0].expectedCollectionRule).toContain(
      "Pasal 10 ayat (1) huruf a"
    );
    expect(sameRevenueFixtures[1].expectedCollectionRule).toContain(
      "Pasal 7 ayat (1)–(2)"
    );
  });

  it("tracks platform policy URLs, dates, verification status, and caveats for Rule 2 without fabricating legal bases", () => {
    const r2 = getRuleMetadata("RULE_2_COD_RETURN");
    expect(r2.hasAuthoritativeBase).toBe(false);
    expect(r2.officialSourceUrls).toEqual([]);
    expect(r2.enactedDate).toBeNull();
    expect(r2.effectiveDate).toBeNull();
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
    }
  });

  it("traces concrete versioned boundary examples for thresholds, discounts, and rounding", () => {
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
