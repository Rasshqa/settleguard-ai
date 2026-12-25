import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CANONICAL_HEADERS,
  CANONICAL_HEADER_HASH,
  DEFAULT_STORE_CONTEXT,
  SCHEMA_DRIFT_DEMO_ROWS,
  SCHEMA_DRIFT_HEADERS,
  SCHEMA_DRIFT_HEADER_HASH,
  STANDARD_DEMO_TRANSACTIONS,
  SYNTHETIC_EVIDENCE_META,
  computeHeaderHash,
} from "@/lib/demo/bundles";
import {
  formatBpsPercent,
  formatRupiah,
  stripIngestContext,
} from "@/lib/domain/types";
import { getHourlyWindowStart, hashClientIp } from "@/lib/rate-limit";
import {
  MAX_SPREADSHEET_BYTES,
  MAX_UPLOAD_ROWS,
  UploadValidationError,
  mapCanonicalRowToTransaction,
  parseIntegerIdr,
  parseSpreadsheetBuffer,
} from "@/lib/upload/parse";

describe("Demo bundle invariants", () => {
  it("standard demo has 25 mixed Shopee & TikTok rows totaling Rp38.000.000 (YTD Rp480.000.000)", () => {
    expect(STANDARD_DEMO_TRANSACTIONS).toHaveLength(25);

    const marketplaces = new Set(
      STANDARD_DEMO_TRANSACTIONS.map((tx) => tx.marketplace)
    );
    expect(marketplaces.has("shopee")).toBe(true);
    expect(marketplaces.has("tiktok_shop")).toBe(true);

    const grossTotal = STANDARD_DEMO_TRANSACTIONS.reduce(
      (sum, tx) => sum + tx.gross_amount_idr,
      0
    );
    expect(grossTotal).toBe(38_000_000);
    expect(DEFAULT_STORE_CONTEXT.ytd_prior_revenue_idr).toBe(442_000_000);
    expect(DEFAULT_STORE_CONTEXT.ytd_prior_revenue_idr + grossTotal).toBe(
      480_000_000
    );
  });

  it("standard demo covers all 5 regulatory finding scenarios with integer math", () => {
    for (const tx of STANDARD_DEMO_TRANSACTIONS) {
      expect(Number.isInteger(tx.gross_amount_idr)).toBe(true);
      expect(Number.isInteger(tx.cogs_idr)).toBe(true);
      expect(Number.isInteger(tx.admin_fee_idr)).toBe(true);
      expect(Number.isInteger(tx.shipping_charged_idr)).toBe(true);
      expect(Number.isInteger(tx.net_payout_idr)).toBe(true);
      expect(tx.net_payout_idr).toBe(
        tx.gross_amount_idr - tx.admin_fee_idr - tx.shipping_charged_idr
      );
    }

    // Rule 1: Missing Permen UMKM 3/2026 discount
    const shopeeOvercharged = STANDARD_DEMO_TRANSACTIONS.filter(
      (tx) =>
        !tx.is_cod_return &&
        tx.marketplace === "shopee" &&
        tx.admin_fee_idr > Math.floor((tx.gross_amount_idr * 400) / 10000)
    );
    const tiktokOvercharged = STANDARD_DEMO_TRANSACTIONS.filter(
      (tx) =>
        !tx.is_cod_return &&
        tx.marketplace === "tiktok_shop" &&
        tx.admin_fee_idr > Math.floor((tx.gross_amount_idr * 325) / 10000)
    );
    expect(shopeeOvercharged.length).toBeGreaterThanOrEqual(3);
    expect(tiktokOvercharged.length).toBeGreaterThanOrEqual(3);

    // Rule 2: COD return overcharges
    const codOvercharges = STANDARD_DEMO_TRANSACTIONS.filter(
      (tx) =>
        tx.is_cod_return &&
        (tx.admin_fee_idr > 0 || tx.shipping_charged_idr > 0)
    );
    expect(codOvercharges.length).toBe(3);

    // Rule 3: 3 shipping evidence items linked properly
    const evidenceTxs = STANDARD_DEMO_TRANSACTIONS.filter(
      (tx) => Boolean(tx.evidence_image_url)
    );
    expect(evidenceTxs).toHaveLength(3);
    for (const tx of evidenceTxs) {
      const meta = SYNTHETIC_EVIDENCE_META[tx.evidence_image_url!];
      expect(meta).toBeDefined();
      expect(tx.tracking_number).toBe(meta.tracking_number);
      expect(tx.billed_weight_gram).toBe(meta.billed_weight_gram);
      expect(meta.actual_weight_gram).toBeLessThan(meta.billed_weight_gram);
    }

    // Rule 5: >= 3 SKUs with net margin strictly < 1500 bps
    const skuTotals = new Map<string, { gross: number; netMinusCogs: number }>();
    for (const tx of STANDARD_DEMO_TRANSACTIONS) {
      const prev = skuTotals.get(tx.sku_code) ?? { gross: 0, netMinusCogs: 0 };
      prev.gross += tx.gross_amount_idr;
      prev.netMinusCogs += tx.net_payout_idr - tx.cogs_idr;
      skuTotals.set(tx.sku_code, prev);
    }
    const erodedSkus = [...skuTotals.entries()].filter(([, v]) => {
      const marginBps = Math.floor((v.netMinusCogs * 10000) / v.gross);
      return marginBps < DEFAULT_STORE_CONTEXT.target_margin_bps;
    });
    expect(erodedSkus.length).toBeGreaterThanOrEqual(3);
  });

  it("schema_drift demo has 12 rows and altered unseeded header hash", () => {
    expect(SCHEMA_DRIFT_DEMO_ROWS).toHaveLength(12);
    expect(SCHEMA_DRIFT_HEADERS.length).toBe(CANONICAL_HEADERS.length);
    expect(SCHEMA_DRIFT_HEADER_HASH).not.toBe(CANONICAL_HEADER_HASH);
    for (const row of SCHEMA_DRIFT_DEMO_ROWS) {
      for (const h of SCHEMA_DRIFT_HEADERS) {
        expect(row).toHaveProperty(h);
      }
    }
  });

  it("data/demo CSV bundles exist on disk and match canonical and schema-drift invariants", () => {
    const standardPath = path.resolve(process.cwd(), "data/demo/demo-standard.csv");
    const driftPath = path.resolve(process.cwd(), "data/demo/demo-schema-drift.csv");

    const standardParsed = parseSpreadsheetBuffer(
      "demo-standard.csv",
      fs.readFileSync(standardPath)
    );
    expect(standardParsed.is_canonical).toBe(true);
    expect(standardParsed.header_hash).toBe(CANONICAL_HEADER_HASH);
    expect(standardParsed.rows).toHaveLength(25);
    const standardGross = standardParsed.rows.reduce(
      (sum, row) => sum + parseIntegerIdr(row.gross_amount_idr, 0),
      0
    );
    expect(standardGross).toBe(38_000_000);

    const driftParsed = parseSpreadsheetBuffer(
      "demo-schema-drift.csv",
      fs.readFileSync(driftPath)
    );
    expect(driftParsed.is_canonical).toBe(false);
    expect(driftParsed.header_hash).toBe(SCHEMA_DRIFT_HEADER_HASH);
    expect(driftParsed.rows).toHaveLength(12);
  });
});

describe("Header hash & upload parsing", () => {
  it("computes deterministic order/case-insensitive SHA-256 header hash", () => {
    const shuffled = [...CANONICAL_HEADERS]
      .reverse()
      .map((h) => `  ${h.toUpperCase()} `);
    expect(computeHeaderHash(shuffled)).toBe(CANONICAL_HEADER_HASH);
  });

  it("parses valid canonical CSV and identifies canonical schema", () => {
    const header = CANONICAL_HEADERS.join(",");
    const row =
      "shopee,ORD-1,SKU-1,2026-11-01,2,200000,,16000,0,184000,false,SG-1,JNE,Bogor,Jakarta,1000";
    const result = parseSpreadsheetBuffer(
      "sample.csv",
      Buffer.from(`${header}\n${row}\n`, "utf8")
    );
    expect(result.is_canonical).toBe(true);
    expect(result.rows).toHaveLength(1);

    const tx = mapCanonicalRowToTransaction(
      result.rows[0],
      DEFAULT_STORE_CONTEXT,
      new Map()
    );
    expect(tx.cogs_estimated).toBe(true);
    expect(tx.cogs_idr).toBe(Math.floor((200000 * 6500) / 10000));
    expect(tx.net_payout_idr).toBe(184000);
  });

  it("rejects unsupported extensions, oversized files, and > 200 rows", () => {
    expect(() =>
      parseSpreadsheetBuffer("bad.txt", Buffer.from("a,b\n1,2", "utf8"))
    ).toThrowError(UploadValidationError);

    const oversized = Buffer.alloc(MAX_SPREADSHEET_BYTES + 1, "a");
    expect(() =>
      parseSpreadsheetBuffer("huge.csv", oversized)
    ).toThrowError(/2 MB/);

    const header = "order_id,gross_amount_idr";
    const manyRows = Array.from(
      { length: MAX_UPLOAD_ROWS + 1 },
      (_, i) => `ORD-${i},10000`
    );
    expect(() =>
      parseSpreadsheetBuffer(
        "too-many.csv",
        Buffer.from([header, ...manyRows].join("\n"), "utf8")
      )
    ).toThrowError(/200/);
  });

  it("parses Indonesian formatted Rupiah strings as strict integers", () => {
    expect(parseIntegerIdr("Rp1.250.000")).toBe(1_250_000);
    expect(parseIntegerIdr("Rp 1.250.000,50")).toBe(1_250_000);
    expect(parseIntegerIdr("1,250,000.00")).toBe(1_250_000);
    expect(parseIntegerIdr("Rp 48.000,00")).toBe(48_000);
    expect(parseIntegerIdr("48000.5")).toBe(48_000);
    expect(parseIntegerIdr("-15000")).toBe(-15_000);
    expect(parseIntegerIdr("")).toBe(0);
  });
});

describe("Security, formatting, and state sanitization helpers", () => {
  it("strips internal _ingest metadata from store_context", () => {
    const cleaned = stripIngestContext({
      ...DEFAULT_STORE_CONTEXT,
      _ingest: {
        headers: ["a"],
        raw_rows: [{ a: 1 }],
        evidence_images: [],
        canonical_ready: false,
      },
    });
    expect(cleaned).not.toHaveProperty("_ingest");
    expect(cleaned.store_name).toBe("Kopi Nusantara Sintetis");
  });

  it("hashes client IP deterministically and truncates rate-limit window to UTC hour", () => {
    expect(hashClientIp("203.0.113.10")).toBe(hashClientIp(" 203.0.113.10 "));
    expect(hashClientIp("203.0.113.10")).not.toBe(hashClientIp("203.0.113.11"));
    expect(hashClientIp("203.0.113.10")).toMatch(/^[a-f0-9]{64}$/);

    const w = getHourlyWindowStart(new Date("2026-12-25T07:42:19.500Z"));
    expect(w.toISOString()).toBe("2026-12-25T07:00:00.000Z");
  });

  it("formats integer Rupiah and basis points cleanly", () => {
    expect(formatRupiah(480_000_000)).toBe("Rp480.000.000");
    expect(formatRupiah(-5000)).toBe("-Rp5.000");
    expect(formatBpsPercent(1500)).toBe("15.00%");
    expect(formatBpsPercent(325)).toBe("3.25%");
  });
});
