import { expect, it } from "vitest";
import { GET } from "@/app/api/v1/reports/sample/route";
import { merchantInputs, validateMerchantReport } from "@/lib/upload/merchant-report";
import { parseSpreadsheetBuffer } from "@/lib/upload/parse";

const download = (query: string) => GET(new Request("http://localhost/sample?" + query));

it.each(["format=pdf", "format=csv&seed=", "format=xlsx&seed=0", "format=csv&seed=10000",
  "format=csv&seed=-2", "format=xlsx&seed=1.5"])("rejects invalid samples %s", query => {
  expect(download(query).status).toBe(400);
});

it.each(["csv", "xlsx"])("accepts reordered %s columns without shifting order values", async format => {
  const get = async (seed: number) => {
    const response = download("format=" + format + "&seed=" + seed);
    const sheet = parseSpreadsheetBuffer("example." + format, Buffer.from(await response.arrayBuffer()), format === "xlsx" ? "Detail" : undefined);
    validateMerchantReport(sheet, "tiktok_shop");
    return sheet.rows;
  };
  const rows = await get(2);
  expect(rows).toEqual(await get(2));
  expect(rows[0].order_id).toBe(format === "xlsx" ? "000123456789012345672" : "CONTOH-2-1");
  expect(Number(rows[0].gross_amount_idr)).toBe(140000);
  expect(Number((await get(4))[0].gross_amount_idr)).toBe(180000);
});

it("requires explicit margin, marketplace and prior revenue without duplicates", () => {
  const form = new FormData();
  form.set("file", new File([""], "a.csv"));
  form.set("marketplace", "shopee");
  form.set("ytd_prior_revenue_idr", "0");
  expect(() => merchantInputs(form)).toThrow();
  for (const value of ["", "0", "96", "1.5"]) {
    form.set("margin_percent", value);
    expect(() => merchantInputs(form)).toThrow();
  }
  form.set("margin_percent", "15");
  expect(merchantInputs(form).ytd_prior_revenue_idr).toBe(0);
  form.append("marketplace", "tiktok_shop");
  expect(() => merchantInputs(form)).toThrow();
  form.delete("marketplace");
  expect(() => merchantInputs(form)).toThrow();
});
