import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import {
  CANONICAL_CSV_HEADERS,
  DRIFTED_CSV_HEADERS,
  cloneScenario,
  createTestCaseRow,
  ensureDemoTrackingNumber,
  previewCustomDemoAudit,
  serializeCustomDemoToCsv,
} from "@/lib/demo/custom-builder";
import { CustomDemoUploadRequestSchema } from "@/lib/domain/types";
import { extractWeighingEvidence } from "@/lib/tools/vision-extractor";

describe("custom-demo-builder", () => {
  it("evaluates all 4 built-in scenarios accurately", () => {
    const lengkap = cloneScenario("lengkap");
    const lengkapPreview = previewCustomDemoAudit(
      lengkap.rows,
      lengkap.store_context
    );
    const lengkapTypes = new Set(
      lengkapPreview.findings.map((f) => f.finding_type)
    );
    expect(lengkapTypes.has("ADMIN_DISCOUNT_MISSING")).toBe(true);
    expect(lengkapTypes.has("COD_RETURN_OVERCHARGE")).toBe(true);
    expect(lengkapTypes.has("SHIPPING_DISCREPANCY")).toBe(true);
    expect(lengkapTypes.has("MARGIN_EROSION")).toBe(true);
    expect(lengkapPreview.summary.tax_status).toBe("APPROACHING_THRESHOLD");

    const tax = cloneScenario("lewat_pajak");
    const taxPreview = previewCustomDemoAudit(tax.rows, tax.store_context);
    expect(taxPreview.summary.ytd_total_revenue_idr).toBe(520_000_000);
    expect(taxPreview.summary.tax_status).toBe("EXCEEDED_THRESHOLD");
    expect(taxPreview.summary.estimated_pph22_idr).toBe(100_000);

    const drift = cloneScenario("kolom_berbeda");
    const driftPreview = previewCustomDemoAudit(drift.rows, drift.store_context);
    expect(drift.header_mode).toBe("schema_drift");
    expect(driftPreview.summary.total_leakage_idr).toBeGreaterThan(0);
    expect(driftPreview.summary.eroded_sku_count).toBeGreaterThan(0);

    const healthy = cloneScenario("toko_sehat");
    const healthyPreview = previewCustomDemoAudit(
      healthy.rows,
      healthy.store_context
    );
    expect(healthyPreview.summary.total_leakage_idr).toBe(0);
    expect(healthyPreview.summary.eroded_sku_count).toBe(0);
    expect(healthyPreview.summary.tax_status).toBe("SAFE");
    expect(healthyPreview.findings).toHaveLength(0);
  });

  it("creates targeted rows for every test case kind", () => {
    const baseCtx = cloneScenario("toko_sehat").store_context;

    const adminRow = createTestCaseRow("admin_overcharge", 0);
    const adminRes = previewCustomDemoAudit([adminRow], baseCtx);
    expect(adminRes.findings.some((f) => f.finding_type === "ADMIN_DISCOUNT_MISSING")).toBe(true);

    const codRow = createTestCaseRow("cod_return", 1);
    const codRes = previewCustomDemoAudit([codRow], baseCtx);
    expect(codRes.findings.some((f) => f.finding_type === "COD_RETURN_OVERCHARGE")).toBe(true);

    const shipRow = createTestCaseRow("shipping_mismatch", 2);
    const shipRes = previewCustomDemoAudit([shipRow], baseCtx);
    expect(shipRes.findings.some((f) => f.finding_type === "SHIPPING_DISCREPANCY")).toBe(true);

    const marginRow = createTestCaseRow("low_margin", 3);
    const marginRes = previewCustomDemoAudit([marginRow], baseCtx);
    expect(marginRes.findings.some((f) => f.finding_type === "MARGIN_EROSION")).toBe(true);

    const healthyRow = createTestCaseRow("healthy", 4);
    const healthyRes = previewCustomDemoAudit([healthyRow], baseCtx);
    expect(healthyRes.findings).toHaveLength(0);
    expect(healthyRes.rowBadgesByOrderId[healthyRow.order_id]?.[0]?.kind).toBe("healthy");
  });

  it("estimates COGS from storeContext.default_cogs_bps when cogs_idr is null", () => {
    const baseCtx = {
      ...cloneScenario("toko_sehat").store_context,
      default_cogs_bps: 8500, // 85% -> triggers thin margin under 15% floor
      target_margin_bps: 1500,
    };
    const row = createTestCaseRow("healthy", 0);
    row.gross_amount_idr = 1_000_000;
    row.admin_fee_idr = 40_000; // 4%
    row.cogs_idr = null;

    const preview = previewCustomDemoAudit([row], baseCtx);
    expect(preview.summary.eroded_sku_count).toBe(1);
    expect(preview.skuRecommendations[0]?.cogs_estimated).toBe(true);
    expect(preview.skuRecommendations[0]?.cogs_idr).toBe(212_500); // (850k / 4 qty)
  });

  it("serializes canonical & schema_drift CSV cleanly and neutralizes formula injection", () => {
    const row = createTestCaseRow("healthy", 0);
    row.order_id = "=HYPERLINK(\"http://evil\")";
    row.sku_code = "+SUM(A1:A2)";
    row.cogs_idr = null;

    const canonicalCsv = serializeCustomDemoToCsv([row], "canonical");
    const parsedCanonical = Papa.parse<Record<string, string>>(canonicalCsv, {
      header: true,
    });
    expect(parsedCanonical.meta.fields).toEqual([...CANONICAL_CSV_HEADERS]);
    expect(parsedCanonical.data[0]?.order_id.startsWith("'=")).toBe(true);
    expect(parsedCanonical.data[0]?.sku_code.startsWith("'+")).toBe(true);
    expect(parsedCanonical.data[0]?.cogs_idr).toBe("");

    const driftCsv = serializeCustomDemoToCsv([row], "schema_drift");
    const parsedDrift = Papa.parse<Record<string, string>>(driftCsv, {
      header: true,
    });
    expect(parsedDrift.meta.fields).toEqual([...DRIFTED_CSV_HEADERS]);
    expect(parsedDrift.data[0]?.["Status Retur COD"]).toBe("tidak");
  });

  it("honors explicit custom actual_weight_gram even for preset evidence image paths", async () => {
    const result = await extractWeighingEvidence("/demo/evidence-1.png", {
      tracking_number: "SG-CUSTOM-999",
      actual_weight_gram: 750,
      confidence: 0.99,
    });
    expect(result.weight_gram).toBe(750);
    expect(result.tracking_number).toBe("SG-CUSTOM-999");
    expect(result.confidence).toBe(0.99);
    expect(result.source).toBe("synthetic_fallback");
  });

  it("isolates row badges by row id even when two rows share the same order_id", () => {
    const baseCtx = cloneScenario("toko_sehat").store_context;
    const overcharged = createTestCaseRow("admin_overcharge", 0);
    const healthy = createTestCaseRow("healthy", 1);

    overcharged.id = "dup-a";
    overcharged.order_id = "SHP-DUP-001";
    healthy.id = "dup-b";
    healthy.order_id = "SHP-DUP-001";

    const preview = previewCustomDemoAudit([overcharged, healthy], baseCtx);
    expect(preview.rowBadgesByRowId["dup-a"]?.some((b) => b.kind === "admin")).toBe(true);
    expect(preview.rowBadgesByRowId["dup-b"]).toEqual([
      { kind: "healthy", label: "Normal" },
    ]);
  });

  it("preserves existing tracking numbers and synthesizes a deterministic fallback when blank", () => {
    expect(
      ensureDemoTrackingNumber({
        id: "r-1",
        order_id: "SHP-001",
        tracking_number: "  SG-EXIST-123  ",
      })
    ).toBe("SG-EXIST-123");

    expect(
      ensureDemoTrackingNumber({
        id: "r-2",
        order_id: "shp order #99!",
        tracking_number: "   ",
      })
    ).toBe("SG-RESI-SHPORDER99");

    expect(
      ensureDemoTrackingNumber({
        id: "r-3",
        order_id: "   ",
        tracking_number: "",
      })
    ).toBe("SG-RESI-R-3");
  });

  it("validates custom_demo payloads for canonical and schema_drift modes and rejects invalid ones", () => {
    const validCanonical = CustomDemoUploadRequestSchema.safeParse({
      use_demo: true,
      preset: "custom_demo",
      header_mode: "canonical",
      rows: [
        {
          marketplace: "shopee",
          order_id: "ORD-1",
          sku_code: "SKU-1",
          tx_date: "2026-11-18",
          quantity: 1,
          gross_amount_idr: 1_000_000,
          admin_fee_idr: 80_000,
          shipping_charged_idr: 0,
        },
      ],
    });
    expect(validCanonical.success).toBe(true);

    const validDrift = CustomDemoUploadRequestSchema.safeParse({
      use_demo: true,
      preset: "custom_demo",
      header_mode: "schema_drift",
      rows: [
        {
          marketplace: "tiktok_shop",
          order_id: "ORD-2",
          sku_code: "SKU-2",
          tx_date: "2026-11-18",
          quantity: 2,
          gross_amount_idr: 500_000,
          admin_fee_idr: 32_500,
          shipping_charged_idr: 15_000,
          is_cod_return: true,
        },
      ],
    });
    expect(validDrift.success).toBe(true);

    const invalidEmpty = CustomDemoUploadRequestSchema.safeParse({
      use_demo: true,
      preset: "custom_demo",
      header_mode: "canonical",
      rows: [],
    });
    expect(invalidEmpty.success).toBe(false);

    const invalidNegative = CustomDemoUploadRequestSchema.safeParse({
      use_demo: true,
      preset: "custom_demo",
      header_mode: "canonical",
      rows: [
        {
          marketplace: "shopee",
          order_id: "",
          sku_code: "SKU-1",
          tx_date: "2026/11/18",
          gross_amount_idr: -100,
          admin_fee_idr: 0,
          shipping_charged_idr: 0,
        },
      ],
    });
    expect(invalidNegative.success).toBe(false);
  });
});
