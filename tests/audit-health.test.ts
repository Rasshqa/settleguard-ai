import "./test-db";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { afterAll, expect, it } from "vitest";
import { getPool, closePool } from "@/lib/db/pool";

afterAll(closePool);

function inspect(schema: string, url = process.env.DATABASE_URL) {
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/audit-health.ts"], {
    encoding: "utf8", timeout: 10000,
    env: { NODE_ENV: "test", PATH: process.env.PATH, DATABASE_URL: url, PGOPTIONS:
      `-c search_path=${schema} -c default_transaction_read_only=on` },
  });
  if (result.error) throw result.error;
  return { code: result.status, output: result.stdout + result.stderr };
}

it("redacts configuration and missing-schema errors", () => {
  expect(inspect("public", "postgresql://test:secret@localhost:bad/test")).toEqual({
    code: 1, output: "AUDIT_HEALTH_INVALID_TARGET\n",
  });
  expect(inspect("missing_private_schema")).toEqual({
    code: 1, output: "AUDIT_HEALTH_UNAVAILABLE\n",
  });
}, 20000);

it("reports only bounded aggregate observations and separates intentional jury runs", async () => {
  const schema = "health_" + randomUUID().replaceAll("-", "");
  const client = await getPool().connect();
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query(`
      CREATE TABLE settlement_batches (LIKE public.settlement_batches INCLUDING DEFAULTS);
      CREATE TABLE audit_logs (LIKE public.audit_logs INCLUDING DEFAULTS);
    `);
    const read = () => {
      const result = inspect(schema);
      expect(result.code).toBe(0);
      expect(result.output).not.toContain("private");
      return JSON.parse(result.output);
    };
    expect(read()).toMatchObject({ sampled: 0, max_to_verification_ms: null });
    await client.query(`
      INSERT INTO settlement_batches(thread_id,store_name,file_name,marketplace,status,owner_hash,created_at)
      SELECT n::text,'private-shop','private-file','mixed',status,owner_hash,now()-age
      FROM (VALUES
        (1,'COMPLETED','store:private',interval '30 seconds'),
        (2,'WAITING_HITL','private',interval '30 seconds'),
        (3,'COMPLETED','jury:private',interval '30 seconds'),
        (4,'PROCESSING','private',interval '30 seconds'),
        (5,'FAILED','private',interval '30 seconds'),
        (6,'FAILED','private',interval '2 hours'),
        (7,'COMPLETED','private',interval '30 seconds')
      ) AS data(n,status,owner_hash,age);
      INSERT INTO audit_logs(seq_id,batch_id,batch_seq,actor,action_type,payload,prev_hash,curr_hash,created_at)
      SELECT row_number() OVER (),b.id,seq,'AGENT_NODE','NEURO_SYMBOLIC_' || action,
        jsonb_build_object('draft_source',source,'model','private-model'),'x','y',b.created_at+interval '2 seconds'
      FROM settlement_batches b JOIN (VALUES
        ('1',1,'VERIFIED','gemini_ai'),('2',1,'VERIFIER_RETRY',NULL),
        ('2',2,'VERIFIER_RETRY',NULL),('2',3,'VERIFIED','deterministic_fallback'),
        ('3',1,'VERIFIED','deterministic_fallback'),('7',1,'VERIFIED','private-source')
      ) AS logs(thread,seq,action,source) ON b.thread_id=thread;
    `);
    expect(read()).toEqual({
      sampled: 6, truncated: false, completed: 3, waiting_hitl: 1, failed: 1, processing: 1,
      unknown_status: 0, batches_with_verifier_retry: 1, no_verification: 2, jury_verified: 1,
      gemini_verified: 1, fallback_verified: 1, unknown_source: 1, max_to_verification_ms: 2000,
    });
    await client.query(`INSERT INTO settlement_batches(thread_id,store_name,file_name,marketplace)
      SELECT n::text,'private-shop','private-file','mixed' FROM generate_series(10,209) n`);
    expect(read()).toMatchObject({ sampled: 200, truncated: true, processing: 200, max_to_verification_ms: null });
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    client.release(true);
  }
}, 30000);
