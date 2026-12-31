import { Annotation } from "@langchain/langgraph";
import { z } from "zod";
import {
  TaxStatusSchema,
  type AuditFinding,
  type DeterministicSummary,
  type GateType,
} from "@/lib/domain/types";
import type { SchemaLookupSource } from "@/lib/normalizer/schema-normalizer";
import type { SkuPriceRecommendation } from "@/lib/rules/audit-rules";

export const Gate1DisputeDraftSchema = z.object({
  title: z.string().min(1),
  structured_numbers: z.object({
    total_leakage_idr: z.number().int().min(0),
    admin_discount_leakage_idr: z.number().int().min(0),
    cod_return_leakage_idr: z.number().int().min(0),
    shipping_discrepancy_idr: z.number().int().min(0),
    total_orders: z.number().int().min(0),
    gross_revenue_idr: z.number().int().min(0),
  }).strict(),
  narrative_text: z.string().min(1),
  regulation_refs: z.array(z.string()).default([]),
}).strict();
export type Gate1DisputeDraft = z.infer<typeof Gate1DisputeDraftSchema>;

export const Gate2TaxDraftSchema = z.object({
  title: z.string().min(1),
  structured_numbers: z.object({
    ytd_prior_revenue_idr: z.number().int().min(0),
    batch_gross_revenue_idr: z.number().int().min(0),
    ytd_total_revenue_idr: z.number().int().min(0),
    threshold_idr: z.number().int().min(0),
    estimated_pph22_idr: z.number().int().min(0),
    tax_status: TaxStatusSchema,
  }).strict(),
  narrative_text: z.string().min(1),
  regulation_refs: z.array(z.string()).default([]),
}).strict();
export type Gate2TaxDraft = z.infer<typeof Gate2TaxDraftSchema>;

export const Gate3SkuStructuredItemSchema = z.object({
  sku_code: z.string().min(1),
  current_price_idr: z.number().int().min(0),
  cogs_idr: z.number().int().min(0),
  current_margin_bps: z.number().int(),
  recommended_price_idr: z.number().int().min(0),
  projected_margin_bps: z.number().int(),
}).strict();
export type Gate3SkuStructuredItem = z.infer<
  typeof Gate3SkuStructuredItemSchema
>;

export const Gate3PricingDraftSchema = z.object({
  title: z.string().min(1),
  structured_numbers: z.object({
    eroded_sku_count: z.number().int().min(0),
    sku_items: z.array(Gate3SkuStructuredItemSchema),
  }).strict(),
  narrative_text: z.string().min(1),
  regulation_refs: z.array(z.string()).default([]),
}).strict();
export type Gate3PricingDraft = z.infer<typeof Gate3PricingDraftSchema>;

export const ActionPlanDraftsSchema = z.object({
  dispute_draft: Gate1DisputeDraftSchema,
  tax_draft: Gate2TaxDraftSchema,
  pricing_draft: Gate3PricingDraftSchema,
}).strict();
export type ActionPlanDrafts = z.infer<typeof ActionPlanDraftsSchema>;

export interface HitlDecisionState {
  decision: "APPROVED" | "EDITED" | "REJECTED";
  final_payload?: Record<string, unknown>;
  human_override_diff?: Record<string, unknown>;
  reviewer_note?: string;
}

export const EMPTY_DETERMINISTIC_SUMMARY: DeterministicSummary = {
  total_orders: 0,
  gross_revenue_idr: 0,
  total_leakage_idr: 0,
  admin_discount_leakage_idr: 0,
  cod_return_leakage_idr: 0,
  shipping_discrepancy_idr: 0,
  ytd_prior_revenue_idr: 0,
  ytd_total_revenue_idr: 0,
  tax_status: "SAFE",
  estimated_pph22_idr: 0,
  eroded_sku_count: 0,
};

/**
 * Persistent LangGraph.js state stored inside Neon PostgreSQL checkpointer.
 * Intentionally excludes any local disk file paths.
 */
export const SettleGuardState = Annotation.Root({
  batch_id: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  thread_id: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  marketplace: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "mixed",
  }),
  plan: Annotation<string[]>,
  schema_mapping: Annotation<Record<string, string>>({
    reducer: (_prev, next) => next,
    default: () => ({}),
  }),
  schema_cache_hit: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  schema_source: Annotation<SchemaLookupSource | "">({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  header_hash: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  shipping_sources: Annotation<Record<string, "biteship_live" | "local_fallback">>({
    reducer: (_prev, next) => next,
    default: () => ({}),
  }),
  deterministic_summary: Annotation<DeterministicSummary>({
    reducer: (_prev, next) => next,
    default: () => ({ ...EMPTY_DETERMINISTIC_SUMMARY }),
  }),
  findings: Annotation<AuditFinding[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  sku_recommendations: Annotation<SkuPriceRecommendation[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  dispute_draft: Annotation<Gate1DisputeDraft | Record<string, unknown>>({
    reducer: (_prev, next) => next,
    default: () => ({}),
  }),
  tax_draft: Annotation<Gate2TaxDraft | Record<string, unknown>>({
    reducer: (_prev, next) => next,
    default: () => ({}),
  }),
  pricing_draft: Annotation<Gate3PricingDraft | Record<string, unknown>>({
    reducer: (_prev, next) => next,
    default: () => ({}),
  }),
  draft_source: Annotation<
    "gemini_ai" | "deterministic_fallback" | "unavailable" | ""
  >({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  draft_failed: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  verification_passed: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  verification_errors: Annotation<string[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  retry_count: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  verifier_fallback: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  approval_ids: Annotation<Partial<Record<GateType, string>>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  hitl_decisions: Annotation<Record<string, HitlDecisionState>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
});

export type SettleGuardStateType = typeof SettleGuardState.State;
