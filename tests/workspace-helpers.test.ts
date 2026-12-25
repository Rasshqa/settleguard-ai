import { describe, expect, it } from "vitest";
import {
  AGENT_CORE_GEOMETRY,
  AGENT_CORE_META,
  getAgentCoreTotalTriangles,
  mapBatchStatusToAgentCoreState,
  mapConsoleConnectionToAgentCoreState,
} from "@/components/workspace/agent-core-types";
import { buildSkuMarginRows } from "@/components/workspace/sku-margin-helpers";
import type {
  AuditFinding,
  SettlementTransaction,
  SkuPriceUpdate,
} from "@/lib/domain/types";

describe("agent-core-types helpers", () => {
  it("keeps ultra-low-poly 3D core geometry strictly under 2,000 triangles", () => {
    const total = getAgentCoreTotalTriangles();
    expect(total).toBeGreaterThan(100);
    expect(total).toBeLessThan(2000);
    expect(AGENT_CORE_GEOMETRY.innerIcosahedronDetail).toBeLessThanOrEqual(1);
  });

  it("maps batch and console states to correct visual core states", () => {
    expect(mapBatchStatusToAgentCoreState("PROCESSING")).toBe("auditing");
    expect(mapBatchStatusToAgentCoreState("WAITING_HITL")).toBe("hitl_pause");
    expect(mapBatchStatusToAgentCoreState("COMPLETED")).toBe("completed");
    expect(mapBatchStatusToAgentCoreState("FAILED")).toBe("idle");

    expect(
      mapConsoleConnectionToAgentCoreState("streaming", "PROCESSING")
    ).toBe("auditing");
    expect(
      mapConsoleConnectionToAgentCoreState("paused", "PROCESSING")
    ).toBe("hitl_pause");
    expect(
      mapConsoleConnectionToAgentCoreState("restored", "WAITING_HITL")
    ).toBe("hitl_pause");
    expect(
      mapConsoleConnectionToAgentCoreState("completed", "WAITING_HITL")
    ).toBe("completed");
    expect(
      mapConsoleConnectionToAgentCoreState("error", "PROCESSING")
    ).toBe("idle");

    expect(AGENT_CORE_META.auditing.hex).toBe("#E2FA84");
    expect(AGENT_CORE_META.hitl_pause.hex).toBe("#F59E0B");
    expect(AGENT_CORE_META.completed.hex).toBe("#10B981");
  });
});

describe("buildSkuMarginRows", () => {
  const batchId = "00000000-0000-4000-8000-000000000001";
  const approvalId = "00000000-0000-4000-8000-000000000002";

  const transactions: SettlementTransaction[] = [
    {
      id: "00000000-0000-4000-8000-000000000010",
      batch_id: batchId,
      marketplace: "shopee",
      order_id: "ORD-1",
      sku_code: "SKU-LOW",
      tx_date: "2026-11-01",
      quantity: 2,
      gross_amount_idr: 200_000,
      cogs_idr: 160_000,
      cogs_estimated: true,
      admin_fee_idr: 16_000,
      shipping_charged_idr: 10_000,
      net_payout_idr: 174_000,
      is_cod_return: false,
      tracking_number: null,
      courier: null,
      origin_city: null,
      destination_city: null,
      billed_weight_gram: null,
      evidence_image_url: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000011",
      batch_id: batchId,
      marketplace: "shopee",
      order_id: "ORD-2",
      sku_code: "SKU-HEALTHY",
      tx_date: "2026-11-02",
      quantity: 1,
      gross_amount_idr: 100_000,
      cogs_idr: 50_000,
      cogs_estimated: false,
      admin_fee_idr: 4_000,
      shipping_charged_idr: 0,
      net_payout_idr: 96_000,
      is_cod_return: false,
      tracking_number: null,
      courier: null,
      origin_city: null,
      destination_city: null,
      billed_weight_gram: null,
      evidence_image_url: null,
    },
  ];

  const findings: AuditFinding[] = [
    {
      id: "00000000-0000-4000-8000-000000000020",
      batch_id: batchId,
      transaction_id: null,
      finding_type: "MARGIN_EROSION",
      expected_amount_idr: 105_500,
      actual_amount_idr: 100_000,
      discrepancy_idr: 5_500,
      regulation_ref: "Target Margin UMKM (Lantai 15%)",
      confidence_score: 0.85,
      details: {
        sku_code: "SKU-LOW",
        current_price_idr: 100_000,
        cogs_idr: 80_000,
        cogs_estimated: true,
        avg_admin_bps: 400,
        avg_unit_shipping_idr: 5_000,
        current_margin_bps: 700,
        recommended_price_idr: 105_500,
        projected_margin_bps: 1545,
      },
      created_at: "2026-11-03T00:00:00.000Z",
    },
  ];

  const updates: SkuPriceUpdate[] = [
    {
      id: "00000000-0000-4000-8000-000000000030",
      batch_id: batchId,
      approval_id: approvalId,
      sku_code: "SKU-LOW",
      current_price_idr: 100_000,
      cogs_idr: 80_000,
      current_margin_bps: 700,
      recommended_price_idr: 105_500,
      approved_price_idr: 108_000,
      projected_margin_bps: 1732,
      created_at: "2026-11-03T01:00:00.000Z",
    },
  ];

  it("merges transactions, MARGIN_EROSION findings, and approved SKU updates in integer bps", () => {
    const rows = buildSkuMarginRows(transactions, findings, updates, 1500);
    expect(rows).toHaveLength(2);

    // Lowest margin SKU sorted first
    const low = rows[0];
    expect(low.sku_code).toBe("SKU-LOW");
    expect(low.is_eroded).toBe(true);
    expect(low.cogs_estimated).toBe(true);
    expect(low.is_approved).toBe(true);
    expect(low.current_price_idr).toBe(100_000);
    expect(low.target_price_idr).toBe(108_000);
    expect(low.recommended_price_idr).toBe(105_500);
    expect(low.approved_price_idr).toBe(108_000);
    expect(low.current_margin_bps).toBe(700);
    expect(low.projected_margin_bps).toBe(1732);

    const healthy = rows[1];
    expect(healthy.sku_code).toBe("SKU-HEALTHY");
    expect(healthy.is_eroded).toBe(false);
    expect(healthy.is_approved).toBe(false);
    expect(healthy.current_margin_bps).toBe(4600);
    expect(healthy.projected_margin_bps).toBe(4600);
  });
});
