import "./test-db";
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { getPool, closePool } from "@/lib/db/pool";
import { POST as upload } from "@/app/api/v1/audits/upload/route";
import { GET as stream } from "@/app/api/v1/audits/[threadId]/stream/route";
import { GET as state } from "@/app/api/v1/audits/[threadId]/state/route";
import { POST as resolve } from "@/app/api/v1/hitl/[approvalId]/resolve/route";

afterAll(closePool);
it("reports contention, provider fallback and each persisted gate without disclosing drafts", async () => {
  const url = "http://localhost/api/v1/";
  const launched = await upload(new Request(url, {
    method: "POST", headers: { "content-type": "application/json", "x-real-ip": randomUUID() },
    body: JSON.stringify({ use_demo: true, preset: "standard" }),
  }));
  const { thread_id: threadId, batch_id: batch } = await launched.json();
  const cookie = launched.headers.get("set-cookie")!.split(";")[0];
  const ctx = { params: Promise.resolve({ threadId }) };
  const req = () => new Request(url, { headers: { cookie } });
  const db = getPool();
  const read = async () => {
    const raw = await (await stream(req(), ctx)).text();
    expect(raw).not.toMatch(/"(draft|store_profile|schema_mapping|narrative_text|shipping_sources|verification_errors)":/);
    const frames = raw.split("\n").filter(line => line.startsWith("data: ")).map(line => JSON.parse(line.slice(6)));
    expect(frames.length).toBeGreaterThan(0);
    for (const event of frames) {
      expect(event.run_id).toBe(threadId);
      expect(event.stage).toBeTruthy();
      expect(event.status).toBeTruthy();
      expect(Date.parse(event.timestamp)).toBeGreaterThan(0);
    }
    return frames;
  };
  try {
    const lock = await db.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("SELECT pg_advisory_xact_lock(hashtext($1))", [threadId]);
      const waiting = await read();
      expect(waiting.at(-1)).toMatchObject({ type: "waiting", status: "WAITING_LOCK" });
      expect(waiting.some(e => e.type === "done")).toBe(false);
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
    const initial = await read();
    expect(initial.some(e => e.payload?.verifier_fallback === true)).toBe(true);
    const current = await (await state(req(), ctx)).json();
    expect(current.hitl_approvals).toHaveLength(3);
    for (const gate of current.hitl_approvals) {
      const replay = await read();
      expect(replay.find(e => e.type === "hitl_interrupt")?.payload.gate).toBe(gate.gate_type);
      expect(replay.at(-1).status).toBe("WAITING_HITL");
      const result = await resolve(new Request(url, {
        method: "POST", headers: { cookie, "Idempotency-Key": randomUUID() },
        body: JSON.stringify({ decision: "REJECTED", proposal_version: gate.proposal_version, proposal_hash: gate.proposal_hash }),
      }), { params: Promise.resolve({ approvalId: gate.id }) });
      expect(result.status).toBe(200);
    }
    expect((await read()).at(-1)).toMatchObject({ type: "done", status: "COMPLETED" });
  } finally {
    await db.query("DELETE FROM settlement_batches WHERE id=$1", [batch]);
    for (const table of ["checkpoint_writes", "checkpoint_blobs", "checkpoints"]) {
      await db.query(`DELETE FROM ${table} WHERE thread_id=$1`, [threadId]);
    }
  }
}, 30000);
