import { expect, it } from "vitest";
import { ORDER_FIELDS, RELEASE_FIELDS } from "@/lib/upload/columns";
import { pairedTable } from "@/lib/upload/paired";
import { pastedReport } from "@/lib/upload/report-source";
import { merchantInputs } from "@/lib/upload/merchant-report";

const order = ["shopee", "00012345678901234567", "A", "2026-01-09", "1", "100000", "40000", "false", "", "", "", "", ""];
const payment = [...order.slice(0, 3), "100000", "6000", "1000", "93000", "RELEASED"];
const csv = (rows: string[][]) => rows.map(r => r.join(",")).join("\n");
function pair(payments: string[][], orders = [order], map = RELEASE_FIELDS, paste = false) {
  const body = new FormData();
  const bytes = Buffer.from(csv([ORDER_FIELDS, ...orders]));
  body.set("file", new File([bytes], "orders.csv"));
  const text = csv([RELEASE_FIELDS, ...payments]);
  body.set("release_file", paste ? pastedReport(text.replaceAll(",", "\t")) : new File([text], "paid.csv"));
  if (paste) body.set("release_paste", "1");
  body.set("marketplace", "shopee");
  body.set("margin_percent", "15");
  body.set("ytd_prior_revenue_idr", "0");
  body.set("pair", "1");
  body.set("column_map", JSON.stringify(ORDER_FIELDS));
  body.set("release_column_map", JSON.stringify(map));
  return pairedTable(bytes, merchantInputs(body));
}
it("joins exact text keys and records both source positions", async () => {
  const data = await pair([payment]);
  if ("reconciliation" in data) throw Error("unexpected preview");
  expect(data.rows[0]).toMatchObject({ order_id: order[1], net_payout_idr: "93000" });
  expect(data.provenance.links).toEqual([{ order: 2, release: 2 }]);
  expect(data.provenance.orders.sha256).not.toBe(data.provenance.releases.sha256);
});
it("rejects duplicates, orphan rows and invalid column selection", async () => {
  await expect(pair([payment, payment])).rejects.toThrow(/berulang/);
  await expect(pair([payment], [order, order])).rejects.toThrow(/berulang/);
  await expect(pair([payment, payment.with(1, "X")])).rejects.toThrow(/tidak ditemukan/);
  await expect(pair([payment], [order], RELEASE_FIELDS.with(4, "order_id"))).rejects.toThrow(/kolom/);
});
it("refuses partial, nonfinal, mismatched and malformed releases", async () => {
  for (const [index, value] of [[0, "tiktok_shop"], [1, "12345678901234567"], [1, "Total"], [2, "a"], [2, ""],
    [3, ""], [3, "1000000000000"], [4, ""], [5, ""], [5, "1.5"], [6, ""], [7, "PENDING"], [7, "PARTIAL"]] as const) {
    await expect(pair([payment.with(index, value)])).rejects.toThrow();
  }
});

it("reports signed settled differences without offering audit input or offsetting orders", async () => {
  const data = await pair([payment.with(6, "93001"), payment.with(1, "B").with(6, "92999")], [order, order.with(1, "B")]);
  expect(Object.keys(data)).toEqual(["reconciliation"]);
  if (!("reconciliation" in data)) throw Error("expected preview");
  expect(data.reconciliation).toMatchObject({ status: "NEEDS_VERIFICATION", checked: 2, differences: [
    { order: 2, release: 2, expected: 93000, payout: 93001, payoutDelta: 1 },
    { order: 3, release: 3, expected: 93000, payout: 92999, payoutDelta: -1 },
  ] });
  await expect(pair([payment.with(6, "93001"), payment.with(1, "B").with(4, "")], [order, order.with(1, "B")])).rejects.toThrow();
});

it("separates gross mismatch from release arithmetic at the IDR limit", async () => {
  const data = await pair([payment.with(3, "999999999999").with(6, "999999992999")]);
  if (!("reconciliation" in data)) throw Error("expected gross preview");
  expect(data.reconciliation?.differences[0]).toMatchObject({
    orderGross: 100000, releaseGross: 999999999999, grossDelta: 999999899999, payoutDelta: 0,
  });
  const high = await pair([payment.with(3, "999999999999").with(6, "-999999999999")]);
  if (!("reconciliation" in high)) throw Error("expected payout preview");
  expect(high.reconciliation?.differences[0].payoutDelta).toBe(-1999999992998);
});

it("accepts a pasted settlement against CSV orders with independent source labels", async () => {
  const data = await pair([payment], [order], RELEASE_FIELDS, true);
  if ("reconciliation" in data) throw Error("unexpected difference");
  expect(data.provenance.orders).toMatchObject({ format: "csv", input: "file" });
  expect(data.provenance.releases).toMatchObject({ format: "tsv", input: "paste" });
  expect(data.rows[0].net_payout_idr).toBe("93000");
});
