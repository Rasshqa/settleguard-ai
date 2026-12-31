import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STORE_CONTEXT,
  STANDARD_DEMO_TRANSACTIONS,
} from "@/lib/demo/bundles";
import {
  runDeterministicAudit,
  type ShippingComparisonInput,
} from "@/lib/rules/audit-rules";
import {
  buildDeterministicWhitelist,
  buildVerifiedDeterministicDrafts,
  extractCurrencyLiteralsIdr,
  runVerificationLoop,
  verifyDraftsTwoLayer,
} from "@/lib/agent/verifier";
import type { ActionPlanDrafts } from "@/lib/agent/state";

function buildStandardAuditFixture() {
  const shippingComparisons: ShippingComparisonInput[] = [
    {
      tracking_number: "SG-JNE-2026-001",
      expected_shipping_idr: 20_000,
      actual_weight_gram: 1200,
      billed_weight_gram: 3000,
      billed_weight_kg: 2,
      source: "local_fallback",
      evidence_image_url: "/demo/evidence-1.png",
      vision_confidence: 0.98,
      vision_source: "synthetic_fallback",
    },
    {
      tracking_number: "SG-JNT-2026-002",
      expected_shipping_idr: 14_000,
      actual_weight_gram: 1000,
      billed_weight_gram: 2500,
      billed_weight_kg: 1,
      source: "local_fallback",
      evidence_image_url: "/demo/evidence-2.png",
      vision_confidence: 0.97,
      vision_source: "synthetic_fallback",
    },
    {
      tracking_number: "SG-SCP-2026-003",
      expected_shipping_idr: 18_000,
      actual_weight_gram: 850,
      billed_weight_gram: 2000,
      billed_weight_kg: 1,
      source: "local_fallback",
      evidence_image_url: "/demo/evidence-3.png",
      vision_confidence: 0.96,
      vision_source: "synthetic_fallback",
    },
  ];

  const storeContext = { ...DEFAULT_STORE_CONTEXT };
  const result = runDeterministicAudit(
    STANDARD_DEMO_TRANSACTIONS,
    storeContext,
    shippingComparisons
  );

  const batch = {
    id: "00000000-0000-0000-0000-000000000001",
    thread_id: "sg-test-thread",
    marketplace: "mixed",
    file_name: "demo-standard.csv",
  };

  const findings = result.findings.map((f, i) => ({
    ...f,
    id: `00000000-0000-0000-0001-${String(i + 1).padStart(12, "0")}`,
    batch_id: batch.id,
    created_at: "2026-01-15T00:00:00.000Z",
  }));

  return { batch, storeContext, ...result, findings };
}

function cloneDrafts(drafts: ActionPlanDrafts): ActionPlanDrafts {
  return JSON.parse(JSON.stringify(drafts)) as ActionPlanDrafts;
}

describe("Neuro-Symbolic Verifier (Two-Layer Rp0 Tolerance)", () => {
  it("extracts only explicit Rupiah literals and ignores regulations, percentages, years, weights, and counts", () => {
    const prose = [
      "Sesuai Permen UMKM 3/2026 (diskon 50%) dan PMK 37/2025 (tarif PPh 22 sebesar 0,5% di atas Rp500.000.000),",
      "margin minimum 15% untuk 25 pesanan tahun 2026 dengan berat aktual 1200g.",
      "Total tagihan Rp38.000.000,00 dan potongan Rp 1.250.000,- serta pembulatan Rp500.",
      "Tidak ada penalti Rp0 pada nomor MRP999999. Akhir kalimat Rp480.000.000.",
    ].join(" ");

    expect(extractCurrencyLiteralsIdr(prose)).toEqual([
      500_000_000,
      38_000_000,
      1_250_000,
      500,
      0,
      480_000_000,
    ]);
  });

  it("handles Rp. dot prefix, comma thousand separators, and Indonesian scale suffixes (ribu, juta, miliar)", () => {
    const prose = [
      "Format Rp. 100.000 dan Rp.100.000 serta format koma Rp100,000 dan Rp1,250,000.",
      "Skala Rp500 juta, Rp450 juta, Rp1,5 juta, Rp100 ribu, dan Rp1 miliar.",
      "Abaikan Permen UMKM 3/2026, PMK 37/2025, 50%, 0,5%, 15%, 2026, dan 1200g.",
    ].join(" ");

    expect(extractCurrencyLiteralsIdr(prose)).toEqual([
      100_000,
      100_000,
      100_000,
      1_250_000,
      500_000_000,
      450_000_000,
      1_500_000,
      100_000,
      1_000_000_000,
    ]);

    const fixture = buildStandardAuditFixture();
    const okDrafts = cloneDrafts(
      buildVerifiedDeterministicDrafts(
        fixture.batch,
        fixture.storeContext,
        fixture.summary,
        fixture.findings,
        fixture.skuRecommendations
      )
    );
    okDrafts.tax_draft.narrative_text += " Batas bebas pajak tetap Rp500 juta.";
    expect(
      verifyDraftsTwoLayer(
        okDrafts,
        fixture.summary,
        fixture.findings,
        fixture.storeContext,
        fixture.skuRecommendations
      ).passed
    ).toBe(true);

    const badDrafts = cloneDrafts(okDrafts);
    badDrafts.tax_draft.narrative_text += " Bukan Rp450 juta.";
    const badCheck = verifyDraftsTwoLayer(
      badDrafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );
    expect(badCheck.passed).toBe(false);
    expect(badCheck.errors.some((e) => e.includes("Rp450.000.000"))).toBe(true);
  });

  it("buildVerifiedDeterministicDrafts passes both Layer 1 and Layer 2 with 0 errors on standard demo bundle", () => {
    const fixture = buildStandardAuditFixture();
    const drafts = buildVerifiedDeterministicDrafts(
      fixture.batch,
      fixture.storeContext,
      fixture.summary,
      fixture.findings,
      fixture.skuRecommendations
    );

    const verification = verifyDraftsTwoLayer(
      drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );

    expect(verification.passed).toBe(true);
    expect(verification.errors).toEqual([]);
    expect(verification.layer1_checked).toBeGreaterThanOrEqual(13);
    expect(verification.layer2_checked).toBeGreaterThanOrEqual(6);
  });

  it("builds a whitelist strictly from deterministic integer Rupiah amounts and regulatory constants", () => {
    const fixture = buildStandardAuditFixture();
    const whitelist = buildDeterministicWhitelist(
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );

    expect(whitelist.has(0)).toBe(true);
    expect(whitelist.has(500)).toBe(true);
    expect(whitelist.has(400_000_000)).toBe(true);
    expect(whitelist.has(500_000_000)).toBe(true);
    expect(whitelist.has(fixture.summary.total_leakage_idr)).toBe(true);
    expect(whitelist.has(fixture.summary.gross_revenue_idr)).toBe(true);
    expect(whitelist.has(fixture.storeContext.ytd_prior_revenue_idr)).toBe(true);
    expect(whitelist.has(fixture.summary.total_leakage_idr + 1)).toBe(false);
  });

  it("rejects even a Rp1 mismatch in Layer 1 (structured_numbers)", () => {
    const fixture = buildStandardAuditFixture();
    const drafts = cloneDrafts(
      buildVerifiedDeterministicDrafts(
        fixture.batch,
        fixture.storeContext,
        fixture.summary,
        fixture.findings,
        fixture.skuRecommendations
      )
    );

    drafts.dispute_draft.structured_numbers.total_leakage_idr += 1;

    const verification = verifyDraftsTwoLayer(
      drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );

    expect(verification.passed).toBe(false);
    expect(verification.errors.length).toBeGreaterThanOrEqual(1);
    expect(
      verification.errors.some((e) => e.includes("total_leakage_idr"))
    ).toBe(true);
  });

  it("rejects a Rp1 mismatch in Layer 1 Gate 2 and Gate 3 fields", () => {
    const fixture = buildStandardAuditFixture();
    const drafts = cloneDrafts(
      buildVerifiedDeterministicDrafts(
        fixture.batch,
        fixture.storeContext,
        fixture.summary,
        fixture.findings,
        fixture.skuRecommendations
      )
    );

    drafts.tax_draft.structured_numbers.estimated_pph22_idr += 1;
    if (drafts.pricing_draft.structured_numbers.sku_items.length > 0) {
      drafts.pricing_draft.structured_numbers.sku_items[0].recommended_price_idr += 1;
    }

    const verification = verifyDraftsTwoLayer(
      drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );

    expect(verification.passed).toBe(false);
    expect(
      verification.errors.some((e) => e.includes("estimated_pph22_idr"))
    ).toBe(true);
    expect(
      verification.errors.some((e) => e.includes("recommended_price_idr"))
    ).toBe(true);
  });

  it("rejects even a Rp1 hallucinated currency literal in Layer 2 (narrative_text)", () => {
    const fixture = buildStandardAuditFixture();
    const drafts = cloneDrafts(
      buildVerifiedDeterministicDrafts(
        fixture.batch,
        fixture.storeContext,
        fixture.summary,
        fixture.findings,
        fixture.skuRecommendations
      )
    );

    const hallucinated = fixture.summary.total_leakage_idr + 1;
    const formatted = `Rp${hallucinated
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
    drafts.dispute_draft.narrative_text += ` Estimasi revisi manual ${formatted}.`;

    const verification = verifyDraftsTwoLayer(
      drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );

    expect(verification.passed).toBe(false);
    expect(verification.errors.some((e) => e.includes("Layer 2"))).toBe(true);
  });

  it("does NOT trigger false positives on non-currency regulation numbers in narrative_text", () => {
    const fixture = buildStandardAuditFixture();
    const drafts = cloneDrafts(
      buildVerifiedDeterministicDrafts(
        fixture.batch,
        fixture.storeContext,
        fixture.summary,
        fixture.findings,
        fixture.skuRecommendations
      )
    );

    drafts.dispute_draft.narrative_text +=
      " Mengacu pada Permen UMKM 3/2026 (diskon 50%), PMK 37/2025 (PPh 22 tarif 0,5%), lantai margin 15%, 25 pesanan tahun 2026, dan selisih berat paket 1200g.";

    const verification = verifyDraftsTwoLayer(
      drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );

    expect(verification.passed).toBe(true);
    expect(verification.errors).toEqual([]);
  });

  it("retries up to 2 times with mismatch feedback and succeeds when LLM self-corrects", async () => {
    const fixture = buildStandardAuditFixture();
    const validDrafts = buildVerifiedDeterministicDrafts(
      fixture.batch,
      fixture.storeContext,
      fixture.summary,
      fixture.findings,
      fixture.skuRecommendations
    );
    const badDrafts = cloneDrafts(validDrafts);
    badDrafts.dispute_draft.structured_numbers.total_leakage_idr += 1;

    const draftFn = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true as const,
        drafts: badDrafts,
        source: "gemini_ai" as const,
      })
      .mockResolvedValueOnce({
        ok: true as const,
        drafts: validDrafts,
        source: "gemini_ai" as const,
      });

    const outcome = await runVerificationLoop({
      batch: fixture.batch,
      storeContext: fixture.storeContext,
      summary: fixture.summary,
      findings: fixture.findings,
      skuRecommendations: fixture.skuRecommendations,
      draftFn,
      maxRetries: 2,
    });

    expect(draftFn).toHaveBeenCalledTimes(2);
    expect(draftFn.mock.calls[0][0].verificationErrors).toEqual([]);
    expect(draftFn.mock.calls[1][0].verificationErrors.length).toBeGreaterThan(0);
    expect(outcome.verification_passed).toBe(true);
    expect(outcome.verifier_fallback).toBe(false);
    expect(outcome.retry_count).toBe(1);
    expect(outcome.draft_source).toBe("gemini_ai");
  });

  it("falls back to pre-audited deterministic template after 2 failed retries", async () => {
    const fixture = buildStandardAuditFixture();
    const badDrafts = cloneDrafts(
      buildVerifiedDeterministicDrafts(
        fixture.batch,
        fixture.storeContext,
        fixture.summary,
        fixture.findings,
        fixture.skuRecommendations
      )
    );
    badDrafts.dispute_draft.structured_numbers.total_leakage_idr += 1;

    const draftFn = vi.fn().mockResolvedValue({
      ok: true as const,
      drafts: badDrafts,
      source: "gemini_ai" as const,
    });

    const outcome = await runVerificationLoop({
      batch: fixture.batch,
      storeContext: fixture.storeContext,
      summary: fixture.summary,
      findings: fixture.findings,
      skuRecommendations: fixture.skuRecommendations,
      draftFn,
      maxRetries: 2,
    });

    // 1 initial attempt + 2 retries = 3 total calls
    expect(draftFn).toHaveBeenCalledTimes(3);
    expect(outcome.verification_passed).toBe(true);
    expect(outcome.verifier_fallback).toBe(true);
    expect(outcome.retry_count).toBe(2);
    expect(outcome.draft_source).toBe("deterministic_fallback");

    const finalCheck = verifyDraftsTwoLayer(
      outcome.drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );
    expect(finalCheck.passed).toBe(true);
  });

  it("falls back immediately without crashing when LLM drafter is unavailable or rate-limited", async () => {
    const fixture = buildStandardAuditFixture();
    const draftFn = vi.fn().mockResolvedValue({
      ok: false as const,
      reason: "429 Too Many Requests",
      source: "unavailable" as const,
    });

    const outcome = await runVerificationLoop({
      batch: fixture.batch,
      storeContext: fixture.storeContext,
      summary: fixture.summary,
      findings: fixture.findings,
      skuRecommendations: fixture.skuRecommendations,
      draftFn,
      maxRetries: 2,
    });

    expect(draftFn).toHaveBeenCalledTimes(1);
    expect(outcome.verification_passed).toBe(true);
    expect(outcome.verifier_fallback).toBe(true);
    expect(outcome.draft_source).toBe("deterministic_fallback");

    const finalCheck = verifyDraftsTwoLayer(
      outcome.drafts,
      fixture.summary,
      fixture.findings,
      fixture.storeContext,
      fixture.skuRecommendations
    );
    expect(finalCheck.passed).toBe(true);
  });
});

it.each(["USD 10", "Rp1", "Diskon 99%", "Semua bebas pajak", "Tidak ada temuan",
  "TRX-FAKE Rp38.000.000", "Denda wajib", "2023-01-01", "Pesanan fiktif"])(
  "never publishes unsupported text %s", async claim => {
    const fixture = buildStandardAuditFixture();
    const drafts = buildVerifiedDeterministicDrafts(fixture.batch, fixture.storeContext,
      fixture.summary, fixture.findings, fixture.skuRecommendations);
    drafts.dispute_draft.narrative_text = claim;
    drafts.dispute_draft.regulation_refs = [];
    const result = await runVerificationLoop({ ...fixture,
      draftFn: async () => ({ ok: true, source: "gemini_ai", drafts }),
    });
    expect(result.verifier_fallback).toBe(true);
    expect(result.attempts).toBe(3);
    expect(result.drafts.dispute_draft.narrative_text).not.toBe(claim);
  }
);
