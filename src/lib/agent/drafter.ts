import { recordProviderResult } from "@/lib/tools/provenance";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import type {
  AuditFinding,
  DeterministicSummary,
  StoreContext,
} from "@/lib/domain/types";
import { PMK37_THRESHOLD_IDR, type SkuPriceRecommendation } from "@/lib/rules/audit-rules";
import { ActionPlanDraftsSchema } from "@/lib/agent/state";
import type { BatchDraftMeta, DraftAttemptResult } from "@/lib/agent/verifier";

function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("timeout") ||
    msg.includes("temporar") ||
    msg.includes("503") ||
    msg.includes("overloaded")
  );
}

export interface DraftActionPlansInput {
  batch: BatchDraftMeta;
  storeContext: StoreContext;
  summary: DeterministicSummary;
  findings: AuditFinding[];
  skuRecommendations: SkuPriceRecommendation[];
  verificationErrors?: string[];
}

/**
 * Generates structured drafts for all 3 HITL Gates using Gemini 2.5 Flash
 * with strict Zod output separating structured_numbers from narrative_text.
 * Retries once on 429/transient errors and degrades cleanly without throwing.
 */
export async function draftActionPlansWithGemini(
  input: DraftActionPlansInput
) {
  let result: DraftAttemptResult;
  try {
    result = await requestDraftActionPlansWithGemini(input);
  } catch {
    result = { ok: false, source: "unavailable", reason: "Draft provider unavailable" };
  }
  return recordProviderResult("gemini_draft", result, result.source === "gemini_ai");
}

async function requestDraftActionPlansWithGemini(
  input: DraftActionPlansInput
): Promise<DraftAttemptResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      reason: "Draft provider unavailable",
      source: "unavailable",
    };
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const model = new ChatGoogleGenerativeAI({
    model: modelName,
    apiKey,
    temperature: 0,
    maxRetries: 0,
  });

  const structuredModel = model.withStructuredOutput(ActionPlanDraftsSchema);

  const groundTruth = {
    // Narrative drafting needs the marketplace and totals, never the seller profile.
    marketplace: input.batch.marketplace,
    deterministic_summary: input.summary,
    pmk37_threshold_idr: PMK37_THRESHOLD_IDR,
    finding_counts: {
      admin_discount_missing: input.findings.filter(
        (f) => f.finding_type === "ADMIN_DISCOUNT_MISSING"
      ).length,
      cod_return_overcharge: input.findings.filter(
        (f) => f.finding_type === "COD_RETURN_OVERCHARGE"
      ).length,
      shipping_discrepancy: input.findings.filter(
        (f) => f.finding_type === "SHIPPING_DISCREPANCY"
      ).length,
      margin_erosion: input.findings.filter(
        (f) => f.finding_type === "MARGIN_EROSION"
      ).length,
    },
    sku_recommendations: input.skuRecommendations.map((r) => ({
      sku_code: r.sku_code,
      current_price_idr: r.current_price_idr,
      cogs_idr: r.cogs_idr,
      current_margin_bps: r.current_margin_bps,
      recommended_price_idr: r.recommended_price_idr,
      projected_margin_bps: r.projected_margin_bps,
    })),
  };

  const retrySection =
    input.verificationErrors && input.verificationErrors.length > 0
      ? [
          "",
          "CRITICAL CORRECTION: PREVIOUS DRAFT FAILED NEURO-SYMBOLIC VERIFICATION:",
          ...input.verificationErrors.map((e) => `- ${e}`),
          "Fix EVERY mismatch above to exact Rp0 equality.",
        ].join("\n")
      : "";

  const prompt = [
    "You are SettleGuard AI drafting 3 formal Indonesian UMKM action-plan documents for human review (HITL Gates).",
    "Separate structured_numbers (exact integer Rupiah / basis points) from narrative_text (clear formal Bahasa Indonesia prose).",
    "STRICT RULE: Every number in structured_numbers MUST match the ground truth below EXACTLY (Rp0 tolerance).",
    "STRICT RULE: Every Rp... currency amount written inside narrative_text MUST be copied verbatim from the ground truth integer Rupiah values (e.g., Rp500.000.000). Never invent, round, or sum new Rp amounts.",
    "Regulations to reference accurately: Permen UMKM No. 3/2026 (50% admin discount), PMK 37/2025 (threshold Rp500.000.000, PPh 22 tarif 0,5%).",
    "",
    `GROUND TRUTH JSON:\n${JSON.stringify(groundTruth, null, 2)}`,
    retrySection,
  ].join("\n");

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await structuredModel.invoke(prompt, { signal: AbortSignal.timeout(5000) });
      const parsed = ActionPlanDraftsSchema.safeParse(response);
      if (!parsed.success) {
        return {
          ok: false,
          reason: "Invalid draft structure",
          source: "unavailable",
        };
      }
      return {
        ok: true,
        drafts: parsed.data,
        source: "gemini_ai",
      };
    } catch (error) {
      if (attempt === 0 && isTransientError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break;
    }
  }

  return {
    ok: false,
    reason: "Gemini drafting failed",
    source: "unavailable",
  };
}
