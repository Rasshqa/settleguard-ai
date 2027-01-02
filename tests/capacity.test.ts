import "./test-db";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { POST as upload } from "@/app/api/v1/audits/upload/route";
import { POST as prepare } from "@/app/api/v1/audits/upload/session/route";
import { POST as issue } from "@/app/api/v1/jury/route";
import { getPool, closePool } from "@/lib/db/pool";
import * as chain from "@/lib/audit/hash-chain";

it("shares the last slot across anonymous presets and jury uploads, including expired sessions", async () => {
  // Private table copies keep parallel suites from changing the capacity under test.
  const schema = "cap_" + randomUUID().replaceAll("-", "");
  const db = getPool();
  await db.query("CREATE SCHEMA " + schema);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: "-c search_path=" + schema });
  try {
    for (const table of ["settlement_batches","settlement_transactions","audit_logs","upload_sessions","rate_limits"]) {
      await pool.query("CREATE TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)");
    }
    globalThis.__settleGuardPgPool = pool;
    vi.stubEnv("SG_GUEST_BATCH_LIMIT", "2");
    const origin = "https://demo.example.test";
    vi.stubEnv("MERCHANT_ORIGIN", origin);
    const headers = { origin, "x-real-ip": randomUUID() };
    const session = await prepare(new Request(origin, {method:"POST", headers}));
    const cookie = session.headers.get("set-cookie")!.split(";")[0];
    const key = randomUUID();
    const preset = (id = key, name = "standard") => upload(new Request(origin, {
      method:"POST", headers:{...headers,cookie,"content-type":"application/json","idempotency-key":id},
      body:JSON.stringify({use_demo:true,preset:name}),
    }));
    const guest = async () => {
      const pkg = await issue(new Request(origin + "/?format=csv&scenario=normal",{method:"POST",headers}));
      const files: string[] = await pkg.json();
      const form = new FormData();
      form.set("format","csv");
      files.forEach((f,i) => form.set(i ? "release_file" : "file",new Blob([Uint8Array.from(Buffer.from(f,"base64"))]),"test"));
      return upload(new Request(origin,{method:"POST",headers:{...headers,"x-jury":"1",
        cookie:pkg.headers.get("set-cookie")!.split(";")[0]},body:form}));
    };
    const store = randomUUID();
    await pool.query(`INSERT INTO settlement_batches(thread_id,store_id,owner_hash,store_name,marketplace,file_name)
      VALUES('merchant',$1,$2,'synthetic','mixed','test')`,[store,"store:"+store]);
    vi.spyOn(chain,"appendAuditChainLog").mockRejectedValueOnce(new Error("rollback fixture"));
    expect((await preset()).status).toBe(500);
    const first = await preset();
    expect(first.status).toBe(201);
    const attempts = await Promise.all([guest(),guest(),preset(randomUUID()),preset(randomUUID(),"schema_drift")]);
    expect(attempts.map(r=>r.status).sort()).toEqual([201,503,503,503]);
    await pool.query("UPDATE upload_sessions SET expires_at=now()");
    expect((await guest()).status).toBe(503);
    expect((await preset(randomUUID())).status).toBe(503);
    expect((await preset(key,"schema_drift")).status).toBe(409);
    expect(await (await preset()).json()).toEqual(await first.json());
    vi.stubEnv("SG_GUEST_BATCH_LIMIT","bad");
    expect((await preset(randomUUID())).status).toBe(503);
    expect((await pool.query("SELECT 1 FROM settlement_batches WHERE store_id IS NULL")).rowCount).toBe(2);
    expect((await pool.query("SELECT 1 FROM audit_logs")).rowCount).toBe(2);
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    globalThis.__settleGuardPgPool = db;
    await pool.end();
    await db.query("DROP SCHEMA " + schema + " CASCADE");
    await closePool();
  }
});
