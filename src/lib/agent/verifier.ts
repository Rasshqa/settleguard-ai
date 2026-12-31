import {
  formatBpsPercent,
  formatRupiah,
  type AuditFinding,
  type DeterministicSummary,
  type StoreContext,
} from "@/lib/domain/types";
import {
  COD_RETURN_REF,
  MARGIN_EROSION_REF,
  PERMEN_UMKM_REF,
  PMK37_APPROACHING_THRESHOLD_IDR,
  PMK37_REF,
  PMK37_THRESHOLD_IDR,
  PRICE_ROUNDING_STEP_IDR,
  SHIPPING_FORENSICS_REF,
  type SkuPriceRecommendation,
} from "@/lib/rules/audit-rules";
import type { ActionPlanDrafts, Gate3SkuStructuredItem } from "@/lib/agent/state";

export interface BatchDraftMeta {
  id: string;
  thread_id: string;
  marketplace: string;
  file_name: string;
}

export interface TwoLayerVerificationResult {
  passed: boolean;
  errors: string[];
  layer1_checked: number;
  layer2_checked: number;
}

export type DraftAttemptResult =
  | {
      ok: true;
      drafts: ActionPlanDrafts;
      source: "gemini_ai";
    }
  | {
      ok: false;
      reason: string;
      source: "unavailable";
    };

export interface VerificationLoopResult {
  drafts: ActionPlanDrafts;
  verification_passed: boolean;
  verifier_fallback: boolean;
  retry_count: number;
  attempts: number;
  errors_history: string[][];
  draft_source: "gemini_ai" | "deterministic_fallback";
}

/**
 * Extracts ONLY explicit Indonesian Rupiah currency literals from narrative prose.
 * Handles optional dot after "Rp", dot or comma thousand separators, optional
 * whitespace after "Rp", optional ",00" / ",-" / ".00" decimal suffixes stripped
 * to integer Rupiah, and Indonesian scale suffixes (ribu, juta, miliar/milyar).
 * Ignores regulation numbers (Permen UMKM 3/2026, PMK 37/2025), percentages (50%, 0,5%),
 * years (2026), weights (1200g), and plain order counts.
 */
export function extractCurrencyLiteralsIdr(narrative: string): number[] {
  if (!narrative) return [];
  const regex =
    /\bRp\.?\s?(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,])(\d{1,2}|-))?(?!\d)(?:\s*(ribu|juta|miliar|milyar)\b)?/gi;
  const results: number[] = [];

  const scaleMultiplier = (suffix?: string): number => {
    if (!suffix) return 1;
    switch (suffix.toLowerCase()) {
      case "ribu":
        return 1_000;
      case "juta":
        return 1_000_000;
      case "miliar":
      case "milyar":
        return 1_000_000_000;
      default:
        return 1;
    }
  };

  for (const match of narrative.matchAll(regex)) {
    const rawInt = match[1];
    const fracPart = match[3];
    const suffix = match[4];
    if (!rawInt) continue;

    const digitsOnly = rawInt.replace(/[.,]/g, "");
    const baseValue = Number.parseInt(digitsOnly, 10);
    if (!Number.isSafeInteger(baseValue) || baseValue < 0) continue;

    const multiplier = scaleMultiplier(suffix);
    let value = baseValue * multiplier;
    if (fracPart && fracPart !== "-" && multiplier > 1) {
      const denom = 10 ** fracPart.length;
      const fracNum = Number.parseInt(fracPart, 10);
      if (Number.isSafeInteger(fracNum) && fracNum >= 0) {
        value += Math.floor((fracNum * multiplier) / denom);
      }
    }

    if (Number.isSafeInteger(value) && value >= 0) {
      results.push(value);
    }
  }

  return results;
}

/**
 * Builds the strict integer-Rupiah whitelist from the Deterministic Summary,
 * Audit Findings, Store Context, SKU Recommendations, and regulatory constants.
 */
export function buildDeterministicWhitelist(
  summary: DeterministicSummary,
  findings: Array<Pick<AuditFinding, "expected_amount_idr" | "actual_amount_idr" | "discrepancy_idr">>,
  storeContext: StoreContext,
  skuRecommendations: SkuPriceRecommendation[]
): Set<number> {
  const whitelist = new Set<number>([
    0,
    PRICE_ROUNDING_STEP_IDR,
    PMK37_APPROACHING_THRESHOLD_IDR,
    PMK37_THRESHOLD_IDR,
  ]);

  const addInt = (val: unknown) => {
    if (typeof val === "number" && Number.isSafeInteger(val) && val >= 0) {
      whitelist.add(val);
    }
  };

  // Summary figures
  addInt(summary.gross_revenue_idr);
  addInt(summary.total_leakage_idr);
  addInt(summary.admin_discount_leakage_idr);
  addInt(summary.cod_return_leakage_idr);
  addInt(summary.shipping_discrepancy_idr);
  addInt(summary.ytd_prior_revenue_idr);
  addInt(summary.ytd_total_revenue_idr);
  addInt(summary.estimated_pph22_idr);

  // Store Context baseline
  addInt(storeContext.ytd_prior_revenue_idr);

  // Audit Findings amounts
  for (const finding of findings) {
    addInt(finding.expected_amount_idr);
    addInt(finding.actual_amount_idr);
    addInt(finding.discrepancy_idr);
  }

  // SKU Recommendations monetary figures
  for (const rec of skuRecommendations) {
    addInt(rec.current_price_idr);
    addInt(rec.cogs_idr);
    addInt(rec.total_cogs_idr);
    addInt(rec.gross_revenue_idr);
    addInt(rec.avg_unit_shipping_idr);
    addInt(rec.recommended_price_idr);
  }

  return whitelist;
}

/**
 * Pure Two-Layer Neuro-Symbolic Verifier with strict Rp0 tolerance.
 * Layer 1: Exact equality on every structured financial field across Gates 1, 2, and 3.
 * Layer 2: Every explicit Rp... currency literal in narrative_text across all 3 gates
 *          must exist in the deterministic integer-Rupiah whitelist.
 */
export function verifyDraftsTwoLayer(
  drafts: ActionPlanDrafts,
  summary: DeterministicSummary,
  findings: Array<Pick<AuditFinding, "expected_amount_idr" | "actual_amount_idr" | "discrepancy_idr">>,
  storeContext: StoreContext,
  skuRecommendations: SkuPriceRecommendation[]
): TwoLayerVerificationResult {
  const errors: string[] = [];
  let layer1_checked = 0;
  let layer2_checked = 0;

  const checkEqual = (label: string, actual: unknown, expected: unknown) => {
    layer1_checked += 1;
    if (actual !== expected) {
      errors.push(
        `[Layer 1] ${label} mismatch: draft=${String(actual)} expected=${String(expected)}`
      );
    }
  };

  // Layer 1, Gate 1: Dispute Pack structured numbers
  const g1 = drafts.dispute_draft.structured_numbers;
  checkEqual("gate1.total_leakage_idr", g1.total_leakage_idr, summary.total_leakage_idr);
  checkEqual(
    "gate1.admin_discount_leakage_idr",
    g1.admin_discount_leakage_idr,
    summary.admin_discount_leakage_idr
  );
  checkEqual(
    "gate1.cod_return_leakage_idr",
    g1.cod_return_leakage_idr,
    summary.cod_return_leakage_idr
  );
  checkEqual(
    "gate1.shipping_discrepancy_idr",
    g1.shipping_discrepancy_idr,
    summary.shipping_discrepancy_idr
  );
  checkEqual("gate1.total_orders", g1.total_orders, summary.total_orders);
  checkEqual("gate1.gross_revenue_idr", g1.gross_revenue_idr, summary.gross_revenue_idr);

  // Layer 1, Gate 2: Tax Declaration (PMK 37/2025) structured numbers
  const g2 = drafts.tax_draft.structured_numbers;
  checkEqual(
    "gate2.ytd_prior_revenue_idr",
    g2.ytd_prior_revenue_idr,
    summary.ytd_prior_revenue_idr
  );
  checkEqual(
    "gate2.batch_gross_revenue_idr",
    g2.batch_gross_revenue_idr,
    summary.gross_revenue_idr
  );
  checkEqual(
    "gate2.ytd_total_revenue_idr",
    g2.ytd_total_revenue_idr,
    summary.ytd_total_revenue_idr
  );
  checkEqual("gate2.threshold_idr", g2.threshold_idr, PMK37_THRESHOLD_IDR);
  checkEqual(
    "gate2.estimated_pph22_idr",
    g2.estimated_pph22_idr,
    summary.estimated_pph22_idr
  );
  checkEqual("gate2.tax_status", g2.tax_status, summary.tax_status);

  // Layer 1, Gate 3: SKU Price Update structured numbers
  const g3 = drafts.pricing_draft.structured_numbers;
  checkEqual("gate3.eroded_sku_count", g3.eroded_sku_count, summary.eroded_sku_count);
  checkEqual("gate3.sku_items.length", g3.sku_items.length, skuRecommendations.length);

  const expectedSkuMap = new Map<string, SkuPriceRecommendation>();
  for (const rec of skuRecommendations) {
    expectedSkuMap.set(rec.sku_code, rec);
  }

  const seenSkus = new Set<string>();
  for (const item of g3.sku_items) {
    const rec = expectedSkuMap.get(item.sku_code);
    if (!rec) {
      layer1_checked += 1;
      errors.push(`[Layer 1] gate3.sku_items unexpected sku_code=${item.sku_code}`);
      continue;
    }
    if (seenSkus.has(item.sku_code)) {
      layer1_checked += 1;
      errors.push(`[Layer 1] gate3.sku_items duplicate sku_code=${item.sku_code}`);
      continue;
    }
    seenSkus.add(item.sku_code);

    checkEqual(
      `gate3.${item.sku_code}.current_price_idr`,
      item.current_price_idr,
      rec.current_price_idr
    );
    checkEqual(`gate3.${item.sku_code}.cogs_idr`, item.cogs_idr, rec.cogs_idr);
    checkEqual(
      `gate3.${item.sku_code}.current_margin_bps`,
      item.current_margin_bps,
      rec.current_margin_bps
    );
    checkEqual(
      `gate3.${item.sku_code}.recommended_price_idr`,
      item.recommended_price_idr,
      rec.recommended_price_idr
    );
    checkEqual(
      `gate3.${item.sku_code}.projected_margin_bps`,
      item.projected_margin_bps,
      rec.projected_margin_bps
    );
  }

  for (const rec of skuRecommendations) {
    if (!seenSkus.has(rec.sku_code)) {
      layer1_checked += 1;
      errors.push(`[Layer 1] gate3.sku_items missing sku_code=${rec.sku_code}`);
    }
  }

  // Layer 2: verify explicit Rp... literals across all three narrative strings.
  const whitelist = buildDeterministicWhitelist(
    summary,
    findings,
    storeContext,
    skuRecommendations
  );

  const narratives: Array<{ gate: string; text: string }> = [
    { gate: "gate1.narrative_text", text: drafts.dispute_draft.narrative_text },
    { gate: "gate2.narrative_text", text: drafts.tax_draft.narrative_text },
    { gate: "gate3.narrative_text", text: drafts.pricing_draft.narrative_text },
  ];

  for (const { gate, text } of narratives) {
    const literals = extractCurrencyLiteralsIdr(text);
    for (const amount of literals) {
      layer2_checked += 1;
      if (!whitelist.has(amount)) {
        errors.push(
          `[Layer 2] ${gate} contains unverified currency literal ${formatRupiah(amount)} (not in deterministic whitelist)`
        );
      }
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    layer1_checked,
    layer2_checked,
  };
}

/** Free prose cannot establish that an amount belongs to the named record.
 * Only accept the reviewed text for this run, or a neutral instruction that
 * will be expanded server-side from the same verified records. */
export const reviewInstruction = "Periksa rincian perhitungan sebelum menyetujui.";

export function checkGrounding(drafts: ActionPlanDrafts, expected: ActionPlanDrafts) {
  for (const key of ["dispute_draft", "tax_draft", "pricing_draft"] as const) {
    const actual = drafts[key];
    const reference = expected[key];
    const exact = actual.title === reference.title &&
      actual.narrative_text === reference.narrative_text &&
      JSON.stringify(actual.regulation_refs) === JSON.stringify(reference.regulation_refs);
    const neutral = actual.title === key && actual.narrative_text === reviewInstruction &&
      actual.regulation_refs.length === 0;
    if (!exact && !neutral) return false;
  }
  return true;
}

/**
 * Generates pre-audited deterministic Indonesian drafts for all 3 HITL Gates.
 * Every monetary literal comes strictly from the deterministic whitelist,
 * guaranteeing Rp0 diff under verifyDraftsTwoLayer.
 */
export function buildVerifiedDeterministicDrafts(
  batch: BatchDraftMeta,
  storeContext: StoreContext,
  summary: DeterministicSummary,
  findings: Array<Pick<AuditFinding, "finding_type" | "expected_amount_idr" | "actual_amount_idr" | "discrepancy_idr">>,
  skuRecommendations: SkuPriceRecommendation[]
): ActionPlanDrafts {
  const adminCount = findings.filter(
    (f) => f.finding_type === "ADMIN_DISCOUNT_MISSING"
  ).length;
  const codCount = findings.filter(
    (f) => f.finding_type === "COD_RETURN_OVERCHARGE"
  ).length;
  const shippingCount = findings.filter(
    (f) => f.finding_type === "SHIPPING_DISCREPANCY"
  ).length;

  const disputeNarrative = [
    `Dispute Pack ini disiapkan untuk ${storeContext.store_name} (Settlement Batch ${batch.file_name}, ${summary.total_orders} pesanan, omzet bruto ${formatRupiah(summary.gross_revenue_idr)}).`,
    `Simulasi menemukan potensi selisih sebesar ${formatRupiah(summary.total_leakage_idr)} yang terdiri atas:`,
    `(1) diskon biaya admin ${PERMEN_UMKM_REF} yang belum diterapkan pada ${adminCount} pesanan sebesar ${formatRupiah(summary.admin_discount_leakage_idr)};`,
    `(2) biaya retur COD berlebih pada ${codCount} pesanan sebesar ${formatRupiah(summary.cod_return_leakage_idr)}; serta`,
    `(3) selisih ongkos kirim berdasarkan ${SHIPPING_FORENSICS_REF} pada ${shippingCount} pesanan sebesar ${formatRupiah(summary.shipping_discrepancy_idr)}.`,
    `Periksa kelayakan diskon, ketentuan retur, serta tarif dan bukti pengiriman sebelum mengajukan klaim.`,
  ].join(" ");

  const taxStatusLabel =
    summary.tax_status === "EXCEEDED_THRESHOLD"
      ? "EXCEEDED_THRESHOLD (melebihi ambang simulasi)"
      : summary.tax_status === "APPROACHING_THRESHOLD"
        ? "APPROACHING_THRESHOLD (mendekati ambang simulasi)"
        : "SAFE (masih aman di bawah ambang simulasi)";

  const taxNarrative = [
    "Simulasi internal, bukan penetapan kewajiban pajak.",
    `Perhitungan berdasarkan asumsi ${PMK37_REF}.`,
    `Omzet tahun berjalan sebelum batch ini tercatat ${formatRupiah(summary.ytd_prior_revenue_idr)}, ditambah omzet bruto batch ini sebesar ${formatRupiah(summary.gross_revenue_idr)}, sehingga total omzet YTD mencapai ${formatRupiah(summary.ytd_total_revenue_idr)}.`,
    `Dibandingkan ambang simulasi ${formatRupiah(PMK37_THRESHOLD_IDR)} (zona kewaspadaan ${formatRupiah(PMK37_APPROACHING_THRESHOLD_IDR)}), status Tax Threshold Radar saat ini adalah ${taxStatusLabel}.`,
    summary.estimated_pph22_idr > 0
      ? `Estimasi PPh 22 dengan tarif 0,5% atas kelebihan omzet di atas ${formatRupiah(PMK37_THRESHOLD_IDR)} adalah ${formatRupiah(summary.estimated_pph22_idr)}.`
      : `Simulasi menghasilkan ${formatRupiah(0)} setelah pembulatan. Periksa syarat pemungutan secara terpisah.`,
  ].join(" ");

  const skuItems: Gate3SkuStructuredItem[] = skuRecommendations.map((rec) => ({
    sku_code: rec.sku_code,
    current_price_idr: rec.current_price_idr,
    cogs_idr: rec.cogs_idr,
    current_margin_bps: rec.current_margin_bps,
    recommended_price_idr: rec.recommended_price_idr,
    projected_margin_bps: rec.projected_margin_bps,
  }));

  const targetMarginLabel = formatBpsPercent(storeContext.target_margin_bps);
  const pricingNarrative =
    skuItems.length === 0
      ? `Tidak ada SKU yang terdeteksi di bawah target margin ${targetMarginLabel}. Tidak diperlukan SKU Price Update.`
      : [
          `Ditemukan ${summary.eroded_sku_count} SKU dengan margin bersih di bawah target ${targetMarginLabel} (lantai standar 15%).`,
          `Rekomendasi SKU Price Update dibulatkan ke atas ke kelipatan ${formatRupiah(PRICE_ROUNDING_STEP_IDR)} untuk memulihkan profitabilitas:`,
          skuItems
            .map(
              (item) =>
                `${item.sku_code}: harga saat ini ${formatRupiah(item.current_price_idr)} (HPP ${formatRupiah(item.cogs_idr)}, margin ${formatBpsPercent(item.current_margin_bps)}) -> rekomendasi ${formatRupiah(item.recommended_price_idr)} (proyeksi margin ${formatBpsPercent(item.projected_margin_bps)})`
            )
            .join("; ") + ".",
        ].join(" ");

  return {
    dispute_draft: {
      title: `Dispute Pack: ${storeContext.store_name}`,
      structured_numbers: {
        total_leakage_idr: summary.total_leakage_idr,
        admin_discount_leakage_idr: summary.admin_discount_leakage_idr,
        cod_return_leakage_idr: summary.cod_return_leakage_idr,
        shipping_discrepancy_idr: summary.shipping_discrepancy_idr,
        total_orders: summary.total_orders,
        gross_revenue_idr: summary.gross_revenue_idr,
      },
      narrative_text: disputeNarrative,
      regulation_refs: [PERMEN_UMKM_REF, COD_RETURN_REF, SHIPPING_FORENSICS_REF],
    },
    tax_draft: {
      title: `Tax Declaration ${PMK37_REF}: ${storeContext.store_name}`,
      structured_numbers: {
        ytd_prior_revenue_idr: summary.ytd_prior_revenue_idr,
        batch_gross_revenue_idr: summary.gross_revenue_idr,
        ytd_total_revenue_idr: summary.ytd_total_revenue_idr,
        threshold_idr: PMK37_THRESHOLD_IDR,
        estimated_pph22_idr: summary.estimated_pph22_idr,
        tax_status: summary.tax_status,
      },
      narrative_text: taxNarrative,
      regulation_refs: [PMK37_REF],
    },
    pricing_draft: {
      title: `SKU Price Update: ${summary.eroded_sku_count} SKU Tererosi`,
      structured_numbers: {
        eroded_sku_count: summary.eroded_sku_count,
        sku_items: skuItems,
      },
      narrative_text: pricingNarrative,
      regulation_refs: [MARGIN_EROSION_REF],
    },
  };
}

/**
 * Pure retry-and-fallback orchestration helper for the Two-Layer Verifier.
 * Retries LLM drafting up to `maxRetries` times with specific mismatch feedback,
 * then falls back to the pre-audited deterministic template without crashing.
 */
export async function runVerificationLoop(params: {
  batch: BatchDraftMeta;
  storeContext: StoreContext;
  summary: DeterministicSummary;
  findings: AuditFinding[];
  skuRecommendations: SkuPriceRecommendation[];
  draftFn: (args: {
    attempt: number;
    verificationErrors: string[];
  }) => Promise<DraftAttemptResult>;
  maxRetries?: number;
}): Promise<VerificationLoopResult> {
  const maxRetries = params.maxRetries ?? 2;
  const errorsHistory: string[][] = [];
  let lastErrors: string[] = [];

  for (let retryCount = 0; retryCount <= maxRetries; retryCount += 1) {
    const attemptResult = await params.draftFn({
      attempt: retryCount,
      verificationErrors: lastErrors,
    });

    if (!attemptResult.ok) {
      const fallbackDrafts = buildVerifiedDeterministicDrafts(
        params.batch,
        params.storeContext,
        params.summary,
        params.findings,
        params.skuRecommendations
      );
      return {
        drafts: fallbackDrafts,
        verification_passed: true,
        verifier_fallback: true,
        retry_count: retryCount,
        attempts: retryCount + 1,
        errors_history: errorsHistory,
        draft_source: "deterministic_fallback",
      };
    }

    const check = verifyDraftsTwoLayer(
      attemptResult.drafts,
      params.summary,
      params.findings,
      params.storeContext,
      params.skuRecommendations
    );

    const grounded = buildVerifiedDeterministicDrafts(params.batch, params.storeContext,
      params.summary, params.findings, params.skuRecommendations);
    if (!checkGrounding(attemptResult.drafts, grounded)) check.errors.push("Unsupported narrative");
    if (check.passed && !check.errors.length) {
      return {
        drafts: grounded,
        verification_passed: true,
        verifier_fallback: false,
        retry_count: retryCount,
        attempts: retryCount + 1,
        errors_history: errorsHistory,
        draft_source: "gemini_ai",
      };
    }

    errorsHistory.push(check.errors);
    lastErrors = check.errors;
  }

  const fallbackDrafts = buildVerifiedDeterministicDrafts(
    params.batch,
    params.storeContext,
    params.summary,
    params.findings,
    params.skuRecommendations
  );
  return {
    drafts: fallbackDrafts,
    verification_passed: true,
    verifier_fallback: true,
    retry_count: maxRetries,
    attempts: maxRetries + 1,
    errors_history: errorsHistory,
    draft_source: "deterministic_fallback",
  };
}
