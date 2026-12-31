import { expect, it } from "vitest";
import { evaluateTaxThresholdRadar, getDiscountedAdminBps, roundUpToStep } from "@/lib/rules/audit-rules";
import cases from "./fixtures/rules/radar.json";

it("matches the cumulative demo radar at each rupiah boundary", () => {
  for (const [prior, gross, status, estimate] of cases) {
    expect(evaluateTaxThresholdRadar(Number(prior), Number(gross))).toMatchObject({
      tax_status: status,
      estimated_pph22_idr: estimate,
    });
  }
});

it("keeps simulated discount parameters separate from SKU price rounding", () => {
  expect(getDiscountedAdminBps("shopee")).toBe(400);
  expect(getDiscountedAdminBps("tiktok_shop")).toBe(325);
  expect([0, 499, 500, 501].map(v => roundUpToStep(v))).toEqual([0, 500, 500, 1000]);
});
