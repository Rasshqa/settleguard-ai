import type {
  DeterministicSummary,
  FindingType,
  SettlementTransactionInput,
  StoreContext,
  TaxStatus,
  TransactionMarketplace,
} from "@/lib/domain/types";

// Rule 1: Permen UMKM No. 3/2026 (50% admin fee discount)
export const SHOPEE_BASE_ADMIN_BPS = 800; // 8.00%
export const SHOPEE_DISCOUNTED_ADMIN_BPS = 400; // 4.00%
export const TIKTOK_BASE_ADMIN_BPS = 650; // 6.50%
export const TIKTOK_DISCOUNTED_ADMIN_BPS = 325; // 3.25%

// Rule 4: PMK 37/2025 Tax Threshold Radar (PPh 22 = 0.5% = 50 bps)
export const PMK37_APPROACHING_THRESHOLD_IDR = 400_000_000;
export const PMK37_THRESHOLD_IDR = 500_000_000;
export const PMK37_PPH22_BPS = 50; // 0.5% = 50 bps

// Rule 5: SKU Margin Erosion
export const DEFAULT_TARGET_MARGIN_BPS = 1500; // 15.00%
export const PRICE_ROUNDING_STEP_IDR = 500;

export const PERMEN_UMKM_REF = "Permen UMKM No. 3/2026";
export const COD_RETURN_REF = "Permen UMKM No. 3/2026 & Kebijakan Retur COD";
export const SHIPPING_FORENSICS_REF = "Bukti Timbang Resi & Tarif Kurir";
export const PMK37_REF = "PMK 37/2025";
export const MARGIN_EROSION_REF = "Target Margin UMKM (Lantai 15%)";

/**
 * Formats the regulation reference label for a given target margin floor (in bps).
 */
export function formatMarginErosionRef(targetMarginBps: number): string {
  const safeBps = Math.max(0, Math.trunc(targetMarginBps));
  const whole = Math.floor(safeBps / 100);
  const frac = safeBps % 100;
  const pctLabel =
    frac === 0 ? `${whole}%` : `${whole},${frac.toString().padStart(2, "0")}%`;
  return `Target Margin UMKM (Lantai ${pctLabel})`;
}

export interface ShippingComparisonInput {
  tracking_number?: string | null;
  transaction_id?: string | null;
  expected_shipping_idr: number;
  actual_weight_gram: number;
  billed_weight_gram?: number | null;
  billed_weight_kg?: number;
  source: "biteship_live" | "local_fallback";
  evidence_image_url?: string | null;
  vision_confidence?: number;
  vision_source?: "gemini_vision" | "synthetic_fallback" | "fallback_unavailable";
}

export interface AuditFindingInput {
  transaction_id: string | null;
  finding_type: FindingType;
  expected_amount_idr: number;
  actual_amount_idr: number;
  discrepancy_idr: number;
  regulation_ref: string;
  confidence_score: number;
  details: Record<string, unknown>;
}

export interface SkuPriceRecommendation {
  sku_code: string;
  marketplace: TransactionMarketplace;
  total_quantity: number;
  gross_revenue_idr: number;
  current_price_idr: number;
  cogs_idr: number;
  total_cogs_idr: number;
  cogs_estimated: boolean;
  avg_admin_bps: number;
  avg_unit_shipping_idr: number;
  current_margin_bps: number;
  target_margin_bps: number;
  recommended_price_idr: number;
  projected_margin_bps: number;
}

export type AuditTransactionRow = SettlementTransactionInput & {
  id?: string | null;
};

export interface DeterministicAuditResult {
  summary: DeterministicSummary;
  findings: AuditFindingInput[];
  skuRecommendations: SkuPriceRecommendation[];
}

export function getDiscountedAdminBps(marketplace: TransactionMarketplace): number {
  return marketplace === "tiktok_shop"
    ? TIKTOK_DISCOUNTED_ADMIN_BPS
    : SHOPEE_DISCOUNTED_ADMIN_BPS;
}

export function getBaseAdminBps(marketplace: TransactionMarketplace): number {
  return marketplace === "tiktok_shop"
    ? TIKTOK_BASE_ADMIN_BPS
    : SHOPEE_BASE_ADMIN_BPS;
}

/**
 * Pure integer ceiling division: ceil(numerator / denominator) for non-negative integers.
 */
function intCeilDiv(numerator: number, denominator: number): number {
  const n = Math.trunc(numerator);
  const d = Math.trunc(denominator);
  if (d <= 0) return n;
  if (n <= 0) return 0;
  return Math.floor((n + d - 1) / d);
}

/**
 * Pure integer ceiling to the next multiple of step (e.g. Rp500).
 * ASSUMPTION (#3): negative amounts are clamped to 0 and fractional values are
 * truncated via Math.trunc instead of throwing; step <= 0 is clamped to 1.
 * KNOWN GAP (#3 / follow-up): for step = 500, `safeAmount + safeStep - 1` exceeds
 * Number.MAX_SAFE_INTEGER starting at 9_007_199_254_740_493 and precision overflow
 * can cause a +Rp500 error (verified for 9_007_199_254_740_499 and
 * 9_007_199_254_740_500, both returning 9_007_199_254_741_000 instead of exact
 * 9_007_199_254_740_500). Not all values at or above 9_007_199_254_740_499 are off:
 * 9_007_199_254_740_501 returns the exact 9_007_199_254_741_000. Formula stays
 * unchanged in #3; fix precision in a follow-up (e.g. modulo/remainder or BigInt).
 */
export function roundUpToStep(amountIdr: number, step: number = PRICE_ROUNDING_STEP_IDR): number {
  const safeAmount = Math.max(0, Math.trunc(amountIdr));
  const safeStep = Math.max(1, Math.trunc(step));
  return Math.floor((safeAmount + safeStep - 1) / safeStep) * safeStep;
}

/**
 * Pure integer basis-point net margin calculation (reusable by Gate 3 live preview).
 * ASSUMPTION (#3): unitPriceIdr <= 0 returns 0 rather than a validation error.
 */
export function computeProjectedMarginBps(
  unitPriceIdr: number,
  unitCogsIdr: number,
  adminFeeBps: number,
  unitShippingIdr: number
): number {
  const price = Math.trunc(unitPriceIdr);
  if (price <= 0) return 0;
  const cogs = Math.trunc(unitCogsIdr);
  const shipping = Math.trunc(unitShippingIdr);
  const adminFee = Math.floor((price * Math.trunc(adminFeeBps)) / 10000);
  return Math.floor(((price - cogs - adminFee - shipping) * 10000) / price);
}

/**
 * Computes deterministic recommended unit selling price rounded UP to the next Rp500
 * so that projected net margin meets or exceeds targetMarginBps.
 */
export function computeRecommendedUnitPriceIdr(
  unitCogsIdr: number,
  adminFeeBps: number,
  unitShippingIdr: number,
  targetMarginBps: number
): number {
  const cogs = Math.max(0, Math.trunc(unitCogsIdr));
  const shipping = Math.max(0, Math.trunc(unitShippingIdr));
  const adminBps = Math.max(0, Math.trunc(adminFeeBps));
  const targetBps = Math.max(0, Math.trunc(targetMarginBps));

  // ASSUMPTION (#3): divisor <= 0 uses a 2x landed-cost fallback; safety cap is 50 steps.
  const divisor = 10000 - adminBps - targetBps;
  if (divisor <= 0) {
    // Degenerate target guard: return 2x landed cost rounded up to Rp500
    return Math.max(
      PRICE_ROUNDING_STEP_IDR,
      roundUpToStep((cogs + shipping) * 2, PRICE_ROUNDING_STEP_IDR)
    );
  }

  const numerator = (cogs + shipping) * 10000;
  const rawUnitPrice = intCeilDiv(numerator, divisor);
  let recommended = Math.max(
    PRICE_ROUNDING_STEP_IDR,
    roundUpToStep(rawUnitPrice, PRICE_ROUNDING_STEP_IDR)
  );

  // Guard against 1-bps integer truncation edge cases
  let safety = 0;
  while (
    computeProjectedMarginBps(recommended, cogs, adminBps, shipping) < targetBps &&
    safety < 50
  ) {
    recommended += PRICE_ROUNDING_STEP_IDR;
    safety += 1;
  }

  return recommended;
}

/**
 * Rule 4: PMK 37/2025 Tax Threshold Radar (integer Rupiah, PPh 22 = 0.5% = 50 bps).
 * ASSUMPTION (#3): negative/fractional inputs are clamped to >= 0 and truncated via Math.trunc.
 */
export function evaluateTaxThresholdRadar(
  ytdPriorRevenueIdr: number,
  batchGrossRevenueIdr: number
): {
  ytd_prior_revenue_idr: number;
  ytd_total_revenue_idr: number;
  tax_status: TaxStatus;
  estimated_pph22_idr: number;
} {
  const prior = Math.max(0, Math.trunc(ytdPriorRevenueIdr));
  const batchGross = Math.max(0, Math.trunc(batchGrossRevenueIdr));
  const ytd_total_revenue_idr = prior + batchGross;

  let tax_status: TaxStatus = "SAFE";
  let estimated_pph22_idr = 0;

  if (ytd_total_revenue_idr > PMK37_THRESHOLD_IDR) {
    tax_status = "EXCEEDED_THRESHOLD";
    const excess = ytd_total_revenue_idr - PMK37_THRESHOLD_IDR;
    estimated_pph22_idr = Math.floor((excess * PMK37_PPH22_BPS) / 10000);
  } else if (ytd_total_revenue_idr >= PMK37_APPROACHING_THRESHOLD_IDR) {
    tax_status = "APPROACHING_THRESHOLD";
  }

  return {
    ytd_prior_revenue_idr: prior,
    ytd_total_revenue_idr,
    tax_status,
    estimated_pph22_idr,
  };
}

interface SkuAccumulator {
  sku_code: string;
  marketplace: TransactionMarketplace;
  total_quantity: number;
  gross_revenue_idr: number;
  total_cogs_idr: number;
  total_admin_fee_idr: number;
  total_shipping_idr: number;
  weighted_expected_admin_bps_num: number;
  cogs_estimated: boolean;
}

/**
 * Runs all five deterministic SettleGuard regulatory rules using strict integer
 * Rupiah and integer basis points (zero floating-point arithmetic).
 */
export function runDeterministicAudit(
  transactions: AuditTransactionRow[],
  storeContext: StoreContext,
  shippingComparisons: ShippingComparisonInput[] = []
): DeterministicAuditResult {
  const findings: AuditFindingInput[] = [];

  const shippingByTracking = new Map<string, ShippingComparisonInput>();
  const shippingByTxId = new Map<string, ShippingComparisonInput>();
  // ASSUMPTION (#3): duplicate tracking_number/transaction_id entries silently overwrite earlier ones.
  for (const comp of shippingComparisons) {
    if (comp.tracking_number) {
      shippingByTracking.set(comp.tracking_number.trim(), comp);
    }
    if (comp.transaction_id) {
      shippingByTxId.set(comp.transaction_id.trim(), comp);
    }
  }

  let gross_revenue_idr = 0;
  let admin_discount_leakage_idr = 0;
  let cod_return_leakage_idr = 0;
  let shipping_discrepancy_idr = 0;

  const skuMap = new Map<string, SkuAccumulator>();
  const targetMarginBps = Math.trunc(
    storeContext.target_margin_bps ?? DEFAULT_TARGET_MARGIN_BPS
  );

  // ASSUMPTION (#3): no deduplication by order_id or transaction id; duplicate rows are summed twice.
  for (const tx of transactions) {
    // ASSUMPTION (#3): negative/fractional money values are clamped/truncated; quantity < 1 becomes 1.
    const gross = Math.max(0, Math.trunc(tx.gross_amount_idr));
    const cogs = Math.max(0, Math.trunc(tx.cogs_idr));
    const adminFee = Math.max(0, Math.trunc(tx.admin_fee_idr));
    const shippingCharged = Math.max(0, Math.trunc(tx.shipping_charged_idr));
    const qty = Math.max(1, Math.trunc(tx.quantity));
    const txId = tx.id ? String(tx.id) : null;

    // ASSUMPTION (#3): COD returns (is_cod_return = true) are still counted in gross_revenue_idr
    // and therefore in PMK 37/2025 ytd_total_revenue_idr, while skipping Rules 1, 3, and 5.
    gross_revenue_idr += gross;

    // Rule 2: COD Return Overcharge (expected admin = 0, expected shipping = 0)
    if (tx.is_cod_return) {
      const actualTotal = adminFee + shippingCharged;
      if (actualTotal > 0) {
        cod_return_leakage_idr += actualTotal;
        findings.push({
          transaction_id: txId,
          finding_type: "COD_RETURN_OVERCHARGE",
          expected_amount_idr: 0,
          actual_amount_idr: actualTotal,
          discrepancy_idr: actualTotal,
          regulation_ref: COD_RETURN_REF,
          confidence_score: 1.0,
          details: {
            order_id: tx.order_id,
            marketplace: tx.marketplace,
            sku_code: tx.sku_code,
            admin_fee_idr: adminFee,
            shipping_charged_idr: shippingCharged,
            tracking_number: tx.tracking_number ?? null,
          },
        });
      }
      continue;
    }

    // Rule 1: Permen UMKM No. 3/2026 (50% admin discount)
    const expectedAdminBps = getDiscountedAdminBps(tx.marketplace);
    const baseAdminBps = getBaseAdminBps(tx.marketplace);
    const expectedAdminFee = Math.floor((gross * expectedAdminBps) / 10000);
    if (adminFee > expectedAdminFee) {
      const discrepancy = adminFee - expectedAdminFee;
      admin_discount_leakage_idr += discrepancy;
      findings.push({
        transaction_id: txId,
        finding_type: "ADMIN_DISCOUNT_MISSING",
        expected_amount_idr: expectedAdminFee,
        actual_amount_idr: adminFee,
        discrepancy_idr: discrepancy,
        regulation_ref: PERMEN_UMKM_REF,
        confidence_score: 1.0,
        details: {
          order_id: tx.order_id,
          marketplace: tx.marketplace,
          sku_code: tx.sku_code,
          gross_amount_idr: gross,
          base_admin_bps: baseAdminBps,
          expected_admin_bps: expectedAdminBps,
        },
      });
    }

    // Rule 3: Shipping Forensics
    const comparison =
      (txId ? shippingByTxId.get(txId) : undefined) ??
      (tx.tracking_number
        ? shippingByTracking.get(tx.tracking_number.trim())
        : undefined);

    if (comparison) {
      const expectedShipping = Math.max(
        0,
        Math.trunc(comparison.expected_shipping_idr)
      );
      if (shippingCharged > expectedShipping) {
        const discrepancy = shippingCharged - expectedShipping;
        shipping_discrepancy_idr += discrepancy;
        findings.push({
          transaction_id: txId,
          finding_type: "SHIPPING_DISCREPANCY",
          expected_amount_idr: expectedShipping,
          actual_amount_idr: shippingCharged,
          discrepancy_idr: discrepancy,
          regulation_ref: SHIPPING_FORENSICS_REF,
          confidence_score:
            typeof comparison.vision_confidence === "number"
              ? comparison.vision_confidence
              : 0.95,
          details: {
            order_id: tx.order_id,
            marketplace: tx.marketplace,
            sku_code: tx.sku_code,
            tracking_number: tx.tracking_number ?? comparison.tracking_number ?? null,
            courier: tx.courier ?? null,
            origin_city: tx.origin_city ?? null,
            destination_city: tx.destination_city ?? null,
            billed_weight_gram:
              tx.billed_weight_gram ?? comparison.billed_weight_gram ?? null,
            actual_weight_gram: Math.trunc(comparison.actual_weight_gram),
            billed_weight_kg: comparison.billed_weight_kg ?? null,
            source: comparison.source,
            evidence_image_url:
              tx.evidence_image_url ?? comparison.evidence_image_url ?? null,
            vision_source: comparison.vision_source ?? null,
          },
        });
      }
    }

    // Accumulate non-return transactions by SKU for Rule 5
    // ASSUMPTION (#3): grouping uses sku_code only (ignores marketplace), so mixed-marketplace
    // SKUs keep the first row's marketplace label while blending expected admin bps.
    const skuKey = tx.sku_code.trim();
    const existing = skuMap.get(skuKey);
    if (existing) {
      existing.total_quantity += qty;
      existing.gross_revenue_idr += gross;
      existing.total_cogs_idr += cogs;
      existing.total_admin_fee_idr += adminFee;
      existing.total_shipping_idr += shippingCharged;
      existing.weighted_expected_admin_bps_num += gross * expectedAdminBps;
      existing.cogs_estimated = existing.cogs_estimated || tx.cogs_estimated;
    } else {
      skuMap.set(skuKey, {
        sku_code: skuKey,
        marketplace: tx.marketplace,
        total_quantity: qty,
        gross_revenue_idr: gross,
        total_cogs_idr: cogs,
        total_admin_fee_idr: adminFee,
        total_shipping_idr: shippingCharged,
        weighted_expected_admin_bps_num: gross * expectedAdminBps,
        cogs_estimated: tx.cogs_estimated,
      });
    }
  }

  // Rule 4: PMK 37/2025 Tax Threshold Radar
  const taxRadar = evaluateTaxThresholdRadar(
    storeContext.ytd_prior_revenue_idr,
    gross_revenue_idr
  );

  // Rule 5: SKU Margin Erosion
  const skuRecommendations: SkuPriceRecommendation[] = [];
  for (const acc of skuMap.values()) {
    // ASSUMPTION (#3): SKUs with zero gross revenue (e.g. free samples with cost) are skipped.
    // cogs_idr = 0 with cogs_estimated = false is treated as true zero cost, not unknown cost.
    if (acc.gross_revenue_idr <= 0) continue;
    const netProfit =
      acc.gross_revenue_idr -
      acc.total_cogs_idr -
      acc.total_admin_fee_idr -
      acc.total_shipping_idr;
    const currentMarginBps = Math.floor(
      (netProfit * 10000) / acc.gross_revenue_idr
    );

    // ASSUMPTION (#3): current_margin_bps uses actual admin fee, while recommended_price_idr
    // and projected_margin_bps use weighted expected discounted admin bps.
    if (currentMarginBps < targetMarginBps) {
      const currentUnitPrice = Math.floor(
        acc.gross_revenue_idr / acc.total_quantity
      );
      const unitCogs = intCeilDiv(acc.total_cogs_idr, acc.total_quantity);
      const avgUnitShipping = intCeilDiv(
        acc.total_shipping_idr,
        acc.total_quantity
      );
      const avgAdminBps = intCeilDiv(
        acc.weighted_expected_admin_bps_num,
        acc.gross_revenue_idr
      );
      const recommendedPriceIdr = computeRecommendedUnitPriceIdr(
        unitCogs,
        avgAdminBps,
        avgUnitShipping,
        targetMarginBps
      );
      const projectedMarginBps = computeProjectedMarginBps(
        recommendedPriceIdr,
        unitCogs,
        avgAdminBps,
        avgUnitShipping
      );

      const rec: SkuPriceRecommendation = {
        sku_code: acc.sku_code,
        marketplace: acc.marketplace,
        total_quantity: acc.total_quantity,
        gross_revenue_idr: acc.gross_revenue_idr,
        current_price_idr: currentUnitPrice,
        cogs_idr: unitCogs,
        total_cogs_idr: acc.total_cogs_idr,
        cogs_estimated: acc.cogs_estimated,
        avg_admin_bps: avgAdminBps,
        avg_unit_shipping_idr: avgUnitShipping,
        current_margin_bps: currentMarginBps,
        target_margin_bps: targetMarginBps,
        recommended_price_idr: recommendedPriceIdr,
        projected_margin_bps: projectedMarginBps,
      };
      skuRecommendations.push(rec);

      findings.push({
        transaction_id: null,
        finding_type: "MARGIN_EROSION",
        expected_amount_idr: recommendedPriceIdr,
        actual_amount_idr: currentUnitPrice,
        discrepancy_idr: Math.max(0, recommendedPriceIdr - currentUnitPrice),
        regulation_ref: formatMarginErosionRef(targetMarginBps),
        confidence_score: acc.cogs_estimated ? 0.85 : 1.0,
        details: {
          sku_code: acc.sku_code,
          marketplace: acc.marketplace,
          total_quantity: acc.total_quantity,
          gross_revenue_idr: acc.gross_revenue_idr,
          current_price_idr: currentUnitPrice,
          cogs_idr: unitCogs,
          total_cogs_idr: acc.total_cogs_idr,
          cogs_estimated: acc.cogs_estimated,
          avg_admin_bps: avgAdminBps,
          avg_unit_shipping_idr: avgUnitShipping,
          current_margin_bps: currentMarginBps,
          target_margin_bps: targetMarginBps,
          recommended_price_idr: recommendedPriceIdr,
          projected_margin_bps: projectedMarginBps,
        },
      });
    }
  }

  skuRecommendations.sort((a, b) => a.current_margin_bps - b.current_margin_bps);

  const summary: DeterministicSummary = {
    total_orders: transactions.length,
    gross_revenue_idr,
    total_leakage_idr:
      admin_discount_leakage_idr +
      cod_return_leakage_idr +
      shipping_discrepancy_idr,
    admin_discount_leakage_idr,
    cod_return_leakage_idr,
    shipping_discrepancy_idr,
    ytd_prior_revenue_idr: taxRadar.ytd_prior_revenue_idr,
    ytd_total_revenue_idr: taxRadar.ytd_total_revenue_idr,
    tax_status: taxRadar.tax_status,
    estimated_pph22_idr: taxRadar.estimated_pph22_idr,
    eroded_sku_count: skuRecommendations.length,
  };

  return { summary, findings, skuRecommendations };
}
