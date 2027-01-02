import { z } from "zod";

export const MarketplaceSchema = z.enum(["shopee", "tiktok_shop", "mixed"]);
export type Marketplace = z.infer<typeof MarketplaceSchema>;

export const TransactionMarketplaceSchema = z.enum(["shopee", "tiktok_shop"]);
export type TransactionMarketplace = z.infer<typeof TransactionMarketplaceSchema>;

export const PresetTypeSchema = z.enum(["custom", "standard", "schema_drift"]);
export type PresetType = z.infer<typeof PresetTypeSchema>;

export const BatchStatusSchema = z.enum([
  "PROCESSING",
  "WAITING_HITL",
  "COMPLETED",
  "FAILED",
]);
export type BatchStatus = z.infer<typeof BatchStatusSchema>;

export const FindingTypeSchema = z.enum([
  "ADMIN_DISCOUNT_MISSING",
  "COD_RETURN_OVERCHARGE",
  "SHIPPING_DISCREPANCY",
  "MARGIN_EROSION",
]);
export type FindingType = z.infer<typeof FindingTypeSchema>;

export const TaxStatusSchema = z.enum([
  "SAFE",
  "APPROACHING_THRESHOLD",
  "EXCEEDED_THRESHOLD",
]);
export type TaxStatus = z.infer<typeof TaxStatusSchema>;

export const GateTypeSchema = z.enum([
  "GATE_1_DISPUTE",
  "GATE_2_TAX_PMK37",
  "GATE_3_SKU_PRICING",
]);
export type GateType = z.infer<typeof GateTypeSchema>;

export const HitlDecisionSchema = z.enum([
  "ACTIVE_PENDING",
  "QUEUED_PENDING",
  "APPROVED",
  "EDITED",
  "REJECTED",
]);
export type HitlDecision = z.infer<typeof HitlDecisionSchema>;

export const AuditActorSchema = z.enum([
  "AGENT_NODE",
  "DETERMINISTIC_TOOL",
  "HUMAN_USER",
]);
export type AuditActor = z.infer<typeof AuditActorSchema>;

export const CanonicalFieldSchema = z.enum([
  "marketplace",
  "order_id",
  "sku_code",
  "tx_date",
  "quantity",
  "gross_amount_idr",
  "cogs_idr",
  "admin_fee_idr",
  "shipping_charged_idr",
  "net_payout_idr",
  "is_cod_return",
  "tracking_number",
  "courier",
  "origin_city",
  "destination_city",
  "billed_weight_gram",
]);
export type CanonicalField = z.infer<typeof CanonicalFieldSchema>;

export const StoreContextSchema = z.object({
  store_name: z.string().min(1).max(128).default("Kopi Nusantara Sintetis"),
  ytd_prior_revenue_idr: z.number().int().min(0).default(442_000_000),
  fictional_npwp: z.string().min(1).max(64).default("00.000.000.0-000.000"),
  owner_name: z.string().min(1).max(128).default("Budi Santoso (Sintetis)"),
  address: z
    .string()
    .min(1)
    .max(255)
    .default("Jl. Pajajaran Sintetis No. 88, Bogor"),
  target_margin_bps: z.number().int().min(0).max(9500).default(1500),
  default_cogs_bps: z.number().int().min(0).max(9900).default(6500),
});
export type StoreContext = z.infer<typeof StoreContextSchema>;

export const StoreContextPatchSchema = StoreContextSchema.partial();
export type StoreContextPatch = z.infer<typeof StoreContextPatchSchema>;

export const DEFAULT_STORE_CONTEXT: StoreContext = {
  store_name: "Kopi Nusantara Sintetis",
  ytd_prior_revenue_idr: 442_000_000,
  fictional_npwp: "00.000.000.0-000.000",
  owner_name: "Budi Santoso (Sintetis)",
  address: "Jl. Pajajaran Sintetis No. 88, Bogor",
  target_margin_bps: 1500,
  default_cogs_bps: 6500,
};

export const EvidenceImageRefSchema = z.object({
  tracking_number: z.string().optional(),
  file_name: z.string().min(1),
  mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]),
  url: z.string().min(1),
  actual_weight_gram: z.number().int().positive().optional(),
  confidence: z.number().min(0).max(1).optional(),
});
export type EvidenceImageRef = z.infer<typeof EvidenceImageRefSchema>;

export const RawIngestPayloadSchema = z.object({
  headers: z.array(z.string()),
  raw_rows: z.array(z.record(z.string(), z.unknown())),
  evidence_images: z.array(EvidenceImageRefSchema).default([]),
  manual_photo: z.object({ order_id: z.string(), url: z.string() }).optional(),
  canonical_ready: z.boolean().default(false),
});
export type RawIngestPayload = z.infer<typeof RawIngestPayloadSchema>;

export const StoredStoreContextSchema = StoreContextSchema.extend({
  _ingest: RawIngestPayloadSchema.optional(),
});
export type StoredStoreContext = z.infer<typeof StoredStoreContextSchema>;

export const SettlementBatchSchema = z.object({
  id: z.string().uuid(),
  thread_id: z.string().min(1),
  preset_type: PresetTypeSchema,
  store_name: z.string(),
  marketplace: MarketplaceSchema,
  file_name: z.string(),
  store_context: StoreContextSchema,
  total_orders: z.number().int().min(0),
  gross_revenue_idr: z.number().int().min(0),
  detected_leakage_idr: z.number().int().min(0),
  status: BatchStatusSchema,
  created_at: z.string(),
});
export type SettlementBatch = z.infer<typeof SettlementBatchSchema>;

export const SettlementTransactionInputSchema = z.object({
  marketplace: TransactionMarketplaceSchema,
  order_id: z.string().min(1).max(128),
  sku_code: z.string().min(1).max(64),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  quantity: z.number().int().min(1).default(1),
  gross_amount_idr: z.number().int().min(0),
  cogs_idr: z.number().int().min(0).default(0),
  cogs_estimated: z.boolean().default(false),
  admin_fee_idr: z.number().int().min(0),
  shipping_charged_idr: z.number().int().min(0),
  net_payout_idr: z.number().int(),
  is_cod_return: z.boolean().default(false),
  tracking_number: z.string().max(128).nullable().optional(),
  courier: z.string().max(64).nullable().optional(),
  origin_city: z.string().max(128).nullable().optional(),
  destination_city: z.string().max(128).nullable().optional(),
  billed_weight_gram: z.number().int().min(0).nullable().optional(),
  evidence_image_url: z.string().nullable().optional(),
});
export type SettlementTransactionInput = z.infer<
  typeof SettlementTransactionInputSchema
>;

export const SettlementTransactionSchema =
  SettlementTransactionInputSchema.extend({
    id: z.string().uuid(),
    batch_id: z.string().uuid(),
  });
export type SettlementTransaction = z.infer<typeof SettlementTransactionSchema>;

export const AuditFindingSchema = z.object({
  id: z.string().uuid(),
  batch_id: z.string().uuid(),
  transaction_id: z.string().uuid().nullable().optional(),
  finding_type: FindingTypeSchema,
  expected_amount_idr: z.number().int(),
  actual_amount_idr: z.number().int(),
  discrepancy_idr: z.number().int(),
  regulation_ref: z.string().nullable().optional(),
  confidence_score: z.number(),
  details: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});
export type AuditFinding = z.infer<typeof AuditFindingSchema>;

export const DeterministicSummarySchema = z.object({
  total_orders: z.number().int().min(0),
  gross_revenue_idr: z.number().int().min(0),
  total_leakage_idr: z.number().int().min(0),
  admin_discount_leakage_idr: z.number().int().min(0),
  cod_return_leakage_idr: z.number().int().min(0),
  shipping_discrepancy_idr: z.number().int().min(0),
  ytd_prior_revenue_idr: z.number().int().min(0),
  ytd_total_revenue_idr: z.number().int().min(0),
  tax_status: TaxStatusSchema,
  estimated_pph22_idr: z.number().int().min(0),
  eroded_sku_count: z.number().int().min(0),
});
export type DeterministicSummary = z.infer<typeof DeterministicSummarySchema>;

export const HitlApprovalSchema = z.object({
  proposal_hash: z.string().optional(),
  proposal_version: z.number().optional(),
  id: z.string().uuid(),
  batch_id: z.string().uuid(),
  thread_id: z.string(),
  gate_type: GateTypeSchema,
  idempotency_key: z.string().nullable().optional(),
  proposed_payload: z.record(z.string(), z.unknown()),
  final_payload: z.record(z.string(), z.unknown()).nullable().optional(),
  human_override_diff: z.record(z.string(), z.unknown()).nullable().optional(),
  decision: HitlDecisionSchema,
  reviewer_note: z.string().nullable().optional(),
  generated_artifact_url: z.string().nullable().optional(),
  resolved_at: z.string().nullable().optional(),
  created_at: z.string(),
});
export type HitlApproval = z.infer<typeof HitlApprovalSchema>;

export const SkuPriceUpdateSchema = z.object({
  id: z.string().uuid(),
  batch_id: z.string().uuid(),
  approval_id: z.string().uuid(),
  sku_code: z.string(),
  current_price_idr: z.number().int().min(0),
  cogs_idr: z.number().int().min(0),
  current_margin_bps: z.number().int(),
  recommended_price_idr: z.number().int().min(0),
  approved_price_idr: z.number().int().min(0),
  projected_margin_bps: z.number().int(),
  created_at: z.string(),
});
export type SkuPriceUpdate = z.infer<typeof SkuPriceUpdateSchema>;

export const AuditLogEntrySchema = z.object({
  seq_id: z.number().int(),
  batch_id: z.string().uuid(),
  batch_seq: z.number().int().min(1),
  actor: AuditActorSchema,
  action_type: z.string(),
  payload: z.record(z.string(), z.unknown()),
  prev_hash: z.string(),
  curr_hash: z.string(),
  created_at: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const DemoUploadRequestSchema = z.object({
  use_demo: z.literal(true),
  preset: z.enum(["standard", "schema_drift"]),
  store_context: StoreContextPatchSchema.optional(),
});
export type DemoUploadRequest = z.infer<typeof DemoUploadRequestSchema>;

export const CustomDemoRowInputSchema = z.object({
  marketplace: TransactionMarketplaceSchema,
  order_id: z.string().trim().min(1).max(128),
  sku_code: z.string().trim().min(1).max(64),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  quantity: z.number().int().min(1).default(1),
  gross_amount_idr: z.number().int().min(0),
  cogs_idr: z.number().int().min(0).nullable().optional(),
  admin_fee_idr: z.number().int().min(0),
  shipping_charged_idr: z.number().int().min(0),
  is_cod_return: z.boolean().default(false),
  tracking_number: z.string().trim().max(128).nullable().optional(),
  courier: z.string().trim().max(64).nullable().optional(),
  origin_city: z.string().trim().max(128).nullable().optional(),
  destination_city: z.string().trim().max(128).nullable().optional(),
  billed_weight_gram: z.number().int().min(0).nullable().optional(),
  evidence_image_url: z.string().max(400_000).nullable().optional(),
  actual_weight_gram: z.number().int().positive().nullable().optional(),
});
export type CustomDemoRowInput = z.infer<typeof CustomDemoRowInputSchema>;

export const CustomDemoUploadRequestSchema = z.object({
  use_demo: z.literal(true),
  preset: z.literal("custom_demo"),
  header_mode: z.enum(["canonical", "schema_drift"]).default("canonical"),
  store_context: StoreContextPatchSchema.optional(),
  rows: z.array(CustomDemoRowInputSchema).min(1).max(200),
});
export type CustomDemoUploadRequest = z.infer<typeof CustomDemoUploadRequestSchema>;

export const UploadResponseSchema = z.object({
  batch_id: z.string().uuid(),
  thread_id: z.string().min(1),
  preset_type: PresetTypeSchema,
  total_orders: z.number().int().min(0),
});
export type UploadResponse = z.infer<typeof UploadResponseSchema>;

export const AuditChainSummarySchema = z.object({
  entry_count: z.number().int().min(0),
  latest_seq: z.number().int().min(0),
  latest_hash: z.string().nullable(),
});
export type AuditChainSummary = z.infer<typeof AuditChainSummarySchema>;

export const BatchStateResponseSchema = z.object({
  batch: SettlementBatchSchema,
  store_context: StoreContextSchema,
  transactions: z.array(SettlementTransactionSchema),
  findings: z.array(AuditFindingSchema),
  deterministic_summary: DeterministicSummarySchema.nullable(),
  hitl_approvals: z.array(HitlApprovalSchema),
  sku_price_updates: z.array(SkuPriceUpdateSchema),
  audit_chain_summary: AuditChainSummarySchema,
});
export type BatchStateResponse = z.infer<typeof BatchStateResponseSchema>;

export function stripIngestContext(raw: unknown): StoreContext {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cleaned: Record<string, unknown> = { ...source };
  delete cleaned._ingest;
  return StoreContextSchema.parse(cleaned);
}

export function formatRupiah(amount: number): string {
  const safeInt = Math.trunc(amount);
  const abs = Math.abs(safeInt);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return safeInt < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatBpsPercent(bps: number): string {
  const sign = bps < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(bps));
  const whole = Math.floor(abs / 100);
  const frac = (abs % 100).toString().padStart(2, "0");
  return `${sign}${whole}.${frac}%`;
}
