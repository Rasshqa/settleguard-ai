import type { CanonicalField } from "@/lib/domain/types";

export const CANONICAL_HEADERS = [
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
] as const satisfies readonly CanonicalField[];
