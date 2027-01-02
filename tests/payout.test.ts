import { expect, it } from "vitest";
import { reportTable } from "@/lib/upload/detail-sheet";
import { comparePayouts } from "@/lib/upload/payout";

const head = "reference,date,amount_idr,type,transfer\n";
const pay = "PAY-A,2026-03-01,100000,RELEASED,SINGLE";
const credit = "PAY-A,2026-03-01,99999,CREDIT,SINGLE";
const table = (text: string) => reportTable(Buffer.from(head + text), undefined, 5);
const check = (p: string, b: string) => comparePayouts(table(p), table(b));

it("matches exact references, keeps source positions and computes signed integer deltas", () => {
  const p = pay.replace("PAY-A","PAY-B").replace("100000","999999999998");
  const b = credit.replace("PAY-A","PAY-B").replace("99999","999999999999");
  const result = check(pay + "\n" + p, b + "\n" + credit);
  expect(result.pairs).toMatchObject([
    { reference:"PAY-A", payout:{row:2,amount:100000}, bank:{row:3,amount:99999}, delta:-1 },
    { reference:"PAY-B", delta:1 },
  ]);
  expect(check(pay,credit.replace("99999","100000")).pairs[0].delta).toBe(0);
});

it("reports ambiguous, grouped, debit, missing, pending and incomparable lines without inferring matches", () => {
  for (const [p,b] of [[pay+"\n"+pay,credit], [pay,credit+"\n"+credit.replace("CREDIT","DEBIT")],
    [pay.replace("PAY-A",""),credit], [pay,credit.replace("PAY-A","PAY-a")],
    [pay,credit.replace("SINGLE","GROUPED")], [pay,credit.replace("CREDIT","DEBIT")],
    [pay.replace("RELEASED","PENDING"),credit], [pay,credit.replace("03-01","03-02")]]) {
    const result = check(p,b);
    expect(result.pairs).toEqual([]);
    expect(result.unmatched).toHaveLength(p.split("\n").length + b.split("\n").length);
  }
  expect(JSON.stringify(check(pay,credit.replace("PAY-A","private@example.test")))).not.toContain("private");
});

it("rejects invalid amounts, dates, extra columns and over-limit sources", () => {
  for (const value of ["", "0", "-1", "1.5", "1e4", "1000000000000"]) {
    expect(() => check(pay,credit.replace("99999",value))).toThrow();
  }
  expect(() => check(pay,credit.replace("03-01","02-30"))).toThrow();
  expect(() => check(pay,Array(201).fill(credit).join("\n"))).toThrow();
  expect(() => comparePayouts(table(pay), reportTable(Buffer.from(head.trim()+",account\n"+credit+",123"),undefined,5))).toThrow();
});
