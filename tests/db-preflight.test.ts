import "./test-db";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { closePool, getPool } from "@/lib/db/pool";

afterAll(closePool);

// Use a separate search path for the domain fixture. PostgresSaver uses public.
function preflight(schema: string, databaseUrl = process.env.DATABASE_URL) {
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/db-preflight.ts"], {
    encoding: "utf8",
    timeout: 10000,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      PGOPTIONS: `-c search_path=${schema} -c default_transaction_read_only=on`,
    },
  });
  if (result.error) throw result.error;
  return { code: result.status, output: result.stdout + result.stderr };
}

it("blocks legacy uploads and accepts the migrated schema without changing synthetic batches", async () => {
  const schema = "freeze_" + randomUUID().replaceAll("-", "");
  const sql = readFileSync("db/schema.sql", "utf8");
  const boundary = sql.indexOf("CREATE TABLE IF NOT EXISTS upload_sessions");
  expect(boundary).toBeGreaterThan(0);
  const db = await getPool().connect();
  try {
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`SET search_path TO ${schema}`);
    await db.query(sql.slice(0, boundary));
    await db.query(`
      INSERT INTO settlement_batches (thread_id, store_name, marketplace, file_name)
      SELECT 'demo-' || n, 'Sintetis', 'mixed', 'fixture.csv' FROM generate_series(1,17) n
    `);
    const snapshot = async () => (await db.query("SELECT * FROM settlement_batches ORDER BY id")).rows;
    const legacy = await snapshot();
    const old = preflight(schema);
    expect(old.code).toBe(1);
    for (const item of [
      "upload_sessions", "settlement_batches.owner_hash", "settlement_batches.upload_key",
      "settlement_batches.upload_fingerprint", "settlement_batches.upload_total_orders",
      "settlement_batches.audit_count", "settlement_batches.audit_head",
      "hitl_approvals.proposal_version", "hitl_approvals.decision_hash", "guard_hitl_transition",
    ]) expect(old.output).toContain(item);
    expect(await snapshot()).toEqual(legacy);

    await db.query(sql.slice(boundary));
    const migrated = await snapshot();
    expect(migrated).toEqual(legacy.map(row => ({
      ...row, owner_hash: null, upload_key: null, upload_fingerprint: null,
      upload_total_orders: null, audit_count: 0, audit_head: "GENESIS", store_id: null,
    })));
    expect(preflight(schema)).toEqual({ code: 0, output: "[db:preflight] OK\n" });
    expect(await snapshot()).toEqual(migrated);

    await db.query("DROP INDEX upload_sessions_expiry_idx");
    await db.query("ALTER TABLE settlement_batches ALTER COLUMN audit_head DROP DEFAULT");
    await db.query("ALTER TABLE hitl_approvals DISABLE TRIGGER guard_hitl_transition");
    await db.query("DROP INDEX settlement_batches_owner_upload_key_idx");
    await db.query("CREATE INDEX settlement_batches_owner_upload_key_idx ON settlement_batches (upload_key)");
    const partial = preflight(schema);
    expect(partial.code).toBe(1);
    expect(partial.output).toContain("upload_sessions_expiry_idx");
    expect(partial.output).toContain("settlement_batches.audit_head");
    expect(partial.output).toContain("guard_hitl_transition");
    expect(partial.output).toContain("settlement_batches_owner_upload_key_idx");
    expect(await snapshot()).toEqual(migrated);
  } finally {
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    db.release(true);
  }
}, 30000);

it("returns a redacted configuration error for an invalid connection string", () => {
  const result = preflight("public", "postgresql://user:synthetic_secret@127.0.0.1:invalid/demo_test");
  expect(result.code).toBe(1);
  expect(result.output).toContain("[db:preflight]");
  expect(result.output).not.toContain("synthetic_secret");
});

it("requires an explicit connection instead of guessing the target", () => {
  const result = preflight("public", "");
  expect(result.code).toBe(1);
  expect(result.output).toContain("Set DATABASE_URL explicitly");
});
