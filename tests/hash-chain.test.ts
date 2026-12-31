import crypto from "node:crypto";
import "./test-db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, getPool } from "@/lib/db/pool";
import {
  appendAuditChainLog,
  canonicalJson,
  computeAuditHash,
  getBatchAuditLogs,
  verifyAuditChain,
} from "@/lib/audit/hash-chain";



const TEST_PREFIX = "[TEST-HASH-CHAIN]";
const createdBatchIds: string[] = [];

async function createSyntheticBatch(label: string): Promise<string> {
  const pool = getPool();
  const threadId = `test-hc-${label}-${crypto.randomUUID()}`;
  const res = await pool.query(
    `INSERT INTO settlement_batches (
       thread_id, preset_type, store_name, marketplace, file_name,
       store_context, total_orders, gross_revenue_idr, detected_leakage_idr, status
     )
     VALUES ($1, 'custom', $2, 'mixed', 'test.csv', '{}'::jsonb, 0, 0, 0, 'PROCESSING')
     RETURNING id`,
    [threadId, `${TEST_PREFIX} ${label}`]
  );
  const id = String(res.rows[0].id);
  createdBatchIds.push(id);
  return id;
}

describe("Pure hash-chain helpers", () => {
  it("canonicalJson produces identical output regardless of object key order", () => {
    const a = {
      z: 1,
      a: { d: true, b: [3, { y: "hi", x: "lo" }, null], c: undefined },
      m: "ok",
    };
    const b = {
      m: "ok",
      a: { c: undefined, b: [3, { x: "lo", y: "hi" }, null], d: true },
      z: 1,
    };

    const strA = canonicalJson(a);
    const strB = canonicalJson(b);

    expect(strA).toBe(strB);
    expect(strA).toBe('{"a":{"b":[3,{"x":"lo","y":"hi"},null],"d":true},"m":"ok","z":1}');
  });

  it("canonicalJson handles primitives, null, empty containers, and undefined array items", () => {
    expect(canonicalJson(null)).toBe("null");
    expect(canonicalJson(42)).toBe("42");
    expect(canonicalJson("Rp500.000")).toBe('"Rp500.000"');
    expect(canonicalJson(false)).toBe("false");
    expect(canonicalJson({})).toBe("{}");
    expect(canonicalJson([])).toBe("[]");
    expect(canonicalJson([1, undefined, "a"])).toBe('[1,null,"a"]');
  });

  it("computeAuditHash matches exact SHA-256 specification and detects single-character edits", () => {
    const payload = { discrepancy_idr: 160000, note: "Permen UMKM 3/2026" };
    const expected = crypto
      .createHash("sha256")
      .update(`GENESIS|1|DETERMINISTIC_TOOL|AUDIT_RULE_1|${canonicalJson(payload)}`)
      .digest("hex");

    const actual = computeAuditHash(
      "GENESIS",
      1,
      "DETERMINISTIC_TOOL",
      "AUDIT_RULE_1",
      payload
    );
    expect(actual).toBe(expected);
    expect(actual).toMatch(/^[a-f0-9]{64}$/);

    const mutated = computeAuditHash(
      "GENESIS",
      1,
      "DETERMINISTIC_TOOL",
      "AUDIT_RULE_1",
      { discrepancy_idr: 160001, note: "Permen UMKM 3/2026" }
    );
    expect(mutated).not.toBe(actual);

    const diffPrev = computeAuditHash(
      "0".repeat(64),
      1,
      "DETERMINISTIC_TOOL",
      "AUDIT_RULE_1",
      payload
    );
    expect(diffPrev).not.toBe(actual);

    const diffSeq = computeAuditHash(
      "GENESIS",
      2,
      "DETERMINISTIC_TOOL",
      "AUDIT_RULE_1",
      payload
    );
    expect(diffSeq).not.toBe(actual);
  });
});

describe("Neon PostgreSQL per-batch Audit Chain integration", () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL must be set explicitly for integration tests.");
    }
    // Warm up Neon serverless connection so cold start does not trigger per-test timeouts.
    await getPool().query("SELECT 1");
  }, 30_000);

  afterAll(async () => {
    const pool = getPool();
    if (createdBatchIds.length > 0) {
      await pool.query(
        `DELETE FROM settlement_batches WHERE id = ANY($1::uuid[]) AND store_name LIKE $2`,
        [createdBatchIds, `${TEST_PREFIX}%`]
      );
    }
    await closePool();
  }, 30_000);

  it("verifies an empty chain as valid with checked_count = 0", async () => {
    const batchId = await createSyntheticBatch("empty");
    const result = await verifyAuditChain(batchId);
    expect(result).toEqual({
      valid: true,
      batch_id: batchId,
      checked_count: 0,
      broken_at_seq: null,
    });
  }, 30_000);

  it("appends a multi-entry chain from GENESIS and verifies valid: true", async () => {
    const batchId = await createSyntheticBatch("valid-multi");

    const e1 = await appendAuditChainLog(batchId, "AGENT_NODE", "SCHEMA_CHECK", {
      schema_cache_hit: true,
      columns: ["order_id", "gross_amount_idr"],
    });
    const e2 = await appendAuditChainLog(
      batchId,
      "DETERMINISTIC_TOOL",
      "BITESHIP_RATE_CHECK",
      { source: "local_fallback", billed_weight_gram: 3000, actual_weight_gram: 1200 }
    );
    const e3 = await appendAuditChainLog(batchId, "HUMAN_USER", "GATE_1_APPROVED", {
      decision: "APPROVED",
      total_leakage_idr: 1520000,
    });

    expect(e1.batch_seq).toBe(1);
    expect(e1.prev_hash).toBe("GENESIS");
    expect(e2.batch_seq).toBe(2);
    expect(e2.prev_hash).toBe(e1.curr_hash);
    expect(e3.batch_seq).toBe(3);
    expect(e3.prev_hash).toBe(e2.curr_hash);

    const logs = await getBatchAuditLogs(batchId);
    expect(logs).toHaveLength(3);
    expect(logs.map((l) => l.batch_seq)).toEqual([1, 2, 3]);

    const verification = await verifyAuditChain(batchId);
    expect(verification).toEqual({
      valid: true,
      batch_id: batchId,
      checked_count: 3,
      broken_at_seq: null,
    });
  }, 45_000);

  it("detects a single-character payload mutation directly in Neon with exact broken_at_seq", async () => {
    const batchId = await createSyntheticBatch("tamper-detect");

    await appendAuditChainLog(batchId, "AGENT_NODE", "INGEST", {
      total_orders: 25,
      store: "Kopi Nusantara Sintetis",
    });
    await appendAuditChainLog(batchId, "DETERMINISTIC_TOOL", "SUMMARY", {
      total_leakage_idr: 1250000,
      tax_status: "APPROACHING_THRESHOLD",
    });
    await appendAuditChainLog(batchId, "HUMAN_USER", "GATE_1_RESOLVED", {
      decision: "APPROVED",
      reviewer_note: "Sesuai bukti resi",
    });

    const pool = getPool();
    // Single-digit mutation on entry #2 (1250000 -> 1250001)
    await pool.query(
      `UPDATE audit_logs
       SET payload = jsonb_set(payload, '{total_leakage_idr}', '1250001'::jsonb)
       WHERE batch_id = $1 AND batch_seq = 2`,
      [batchId]
    );

    const verification = await verifyAuditChain(batchId);
    expect(verification.valid).toBe(false);
    expect(verification.batch_id).toBe(batchId);
    expect(verification.broken_at_seq).toBe(2);
    expect(verification.expected_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(verification.actual_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(verification.expected_hash).not.toBe(verification.actual_hash);
    expect(verification.reason).toBeTruthy();
  }, 45_000);

  it("supports caller-managed transaction client and rolls back cleanly on abort", async () => {
    const batchId = await createSyntheticBatch("tx-client");
    const pool = getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const e1 = await appendAuditChainLog(
        batchId,
        "HUMAN_USER",
        "ROLLBACK_TEST",
        { attempted: true },
        client
      );
      expect(e1.batch_seq).toBe(1);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    const logs = await getBatchAuditLogs(batchId);
    expect(logs).toHaveLength(0);

    const committedClient = await pool.connect();
    try {
      await committedClient.query("BEGIN");
      const e1 = await appendAuditChainLog(
        batchId,
        "HUMAN_USER",
        "COMMIT_TEST",
        { committed: true },
        committedClient
      );
      expect(e1.batch_seq).toBe(1);
      await committedClient.query("COMMIT");
    } finally {
      committedClient.release();
    }

    const afterCommit = await verifyAuditChain(batchId);
    expect(afterCommit).toEqual({
      valid: true,
      batch_id: batchId,
      checked_count: 1,
      broken_at_seq: null,
    });
  }, 45_000);

  it("handles concurrent appends across two independent batches and same batch with zero collisions", async () => {
    const [batchA, batchB] = await Promise.all([
      createSyntheticBatch("concurrent-A"),
      createSyntheticBatch("concurrent-B"),
    ]);

    const appendsA = Array.from({ length: 3 }, (_, i) =>
      appendAuditChainLog(batchA, "DETERMINISTIC_TOOL", "PARALLEL_A", {
        worker_index: i,
        batch: "A",
      })
    );
    const appendsB = Array.from({ length: 3 }, (_, i) =>
      appendAuditChainLog(batchB, "AGENT_NODE", "PARALLEL_B", {
        worker_index: i,
        batch: "B",
      })
    );

    const results = await Promise.all([...appendsA, ...appendsB]);
    expect(results).toHaveLength(6);

    const [logsA, logsB, verifyA, verifyB] = await Promise.all([
      getBatchAuditLogs(batchA),
      getBatchAuditLogs(batchB),
      verifyAuditChain(batchA),
      verifyAuditChain(batchB),
    ]);

    expect(logsA.map((l) => l.batch_seq)).toEqual([1, 2, 3]);
    expect(logsB.map((l) => l.batch_seq)).toEqual([1, 2, 3]);
    expect(verifyA).toEqual({
      valid: true,
      batch_id: batchA,
      checked_count: 3,
      broken_at_seq: null,
    });
    expect(verifyB).toEqual({
      valid: true,
      batch_id: batchB,
      checked_count: 3,
      broken_at_seq: null,
    });
  }, 60_000);
});

it("reports truncation even when the remaining prefix is internally consistent", async () => {
  const id = await createSyntheticBatch("truncated");
  try {
    await appendAuditChainLog(id, "AGENT_NODE", "ONE", {});
    await appendAuditChainLog(id, "AGENT_NODE", "TWO", {});
    await getPool().query("DELETE FROM audit_logs WHERE batch_id=$1 AND batch_seq=2", [id]);
    expect(await verifyAuditChain(id)).toMatchObject({ valid: false, incomplete: true, broken_at_seq: 2 });
    await expect(appendAuditChainLog(id, "AGENT_NODE", "THREE", {})).rejects.toThrow("tail mismatch");
  } finally {
    await getPool().query("DELETE FROM settlement_batches WHERE id=$1", [id]);
    await closePool();
  }
});
