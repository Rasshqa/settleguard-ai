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
} from "@/lib/rules/audit-rules";
import {
  getRuleMetadata,
  listRuleMetadata,
  RULE_SET_VERSION,
} from "@/lib/rules/rule-metadata";

describe("rule-metadata traceability contract (#7 / §4.2)", () => {
  it("lists all five deterministic rules marked as simulation with version tags", () => {
    const rules = listRuleMetadata();
    expect(rules).toHaveLength(5);
    expect(RULE_SET_VERSION).toBe("2026.12-sim");

    for (const rule of rules) {
      expect(rule.isSimulation).toBe(true);
      expect(rule.version).toMatch(/^\d+\.\d+\.\d+-sim$/);
      expect(rule.simulationCaveats.length).toBeGreaterThan(0);
    }
  });

  it("keeps authoritative source links and dates for rules with legal bases", () => {
    const r1 = getRuleMetadata("RULE_1_ADMIN_DISCOUNT");
    expect(r1.hasAuthoritativeBase).toBe(true);
    expect(r1.verificationStatus).toBe("SIMULATED_PARTIAL");
    expect(r1.enactedDate).toBe("2026-06-15");
    expect(r1.effectiveDate).toBe("2026-12-17");
    expect(r1.officialSourceUrls.some((u) => u.includes("peraturan.go.id"))).toBe(true);
    expect(r1.exclusions.length).toBeGreaterThan(0);

    const r4 = getRuleMetadata("RULE_4_PMK37_TAX_RADAR");
    expect(r4.hasAuthoritativeBase).toBe(true);
    expect(r4.verificationStatus).toBe("VERIFIED_BASE_SIMULATED_LOGIC");
    expect(r4.enactedDate).toBe("2025-06-11");
    expect(r4.effectiveDate).toBe("2025-07-14");
    expect(r4.officialSourceUrls.some((u) => u.includes("jdih.kemenkeu.go.id"))).toBe(true);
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
