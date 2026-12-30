import "./test-db";
import { randomUUID } from "node:crypto";
import * as chain from "@/lib/audit/hash-chain";
import { afterAll, expect, it, vi } from "vitest";
import { getPool, closePool } from "@/lib/db/pool";
import { POST as upload } from "@/app/api/v1/audits/upload/route";
import { GET as state } from "@/app/api/v1/audits/[threadId]/state/route";
import { GET as stream } from "@/app/api/v1/audits/[threadId]/stream/route";
import { POST as resolve } from "@/app/api/v1/hitl/[approvalId]/resolve/route";
import { GET as download } from "@/app/api/v1/documents/[approvalId]/download/route";
import { GET as logs } from "@/app/api/v1/audit-logs/route";
import { GET as verify } from "@/app/api/v1/audit-logs/verify/route";
import { sessionCookie } from "@/lib/session";
import type { HitlApproval } from "@/lib/domain/types";

afterAll(closePool);
it.each(["standard", "schema_drift"])("isolates %s and binds each gate to the reviewed content", async preset => {
  const url = "http://localhost/api/v1/";
  const response = await upload(new Request(url, {
    method: "POST", headers: { "content-type": "application/json", "x-real-ip": randomUUID() },
    body: JSON.stringify({ use_demo: true, preset }),
  }));
  expect(response.status).toBe(201);
  const { thread_id: threadId, batch_id: batch } = await response.json();
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  const other = sessionCookie + "=" + "b".repeat(64);
  const req = (value = cookie) => new Request(url + "?batch_id=" + batch, { headers: { cookie: value } });
  const ctx = { params: Promise.resolve({ threadId }) };
  const read = async () => (await state(req(), ctx)).json();
  const db = getPool();
  try {
    for (const denied of [other, ""]) {
      expect((await stream(req(denied), ctx)).status).toBe(404);
      expect((await state(req(denied), ctx)).status).toBe(404);
      expect((await logs(req(denied))).status).toBe(404);
      expect((await verify(req(denied))).status).toBe(404);
    }
    const events = await (await stream(req(), ctx)).text();
    expect(events).not.toContain("event: error");
    const initial = await read();
    const exposure = initial.findings.filter((f: { finding_type: string }) => f.finding_type !== "MARGIN_EROSION")
      .reduce((sum: number, f: { discrepancy_idr: number }) => sum + f.discrepancy_idr, 0);
    expect(exposure).toBe(initial.deterministic_summary.total_leakage_idr);
    expect(exposure).toBe(initial.batch.detected_leakage_idr);
    expect(initial.hitl_approvals).toHaveLength(3);
    for (const gate of initial.hitl_approvals as HitlApproval[]) {
      const params = Promise.resolve({ approvalId: gate.id });
      let key = randomUUID();
      await expect(db.query("UPDATE hitl_approvals SET proposed_payload='{}' WHERE id=$1", [gate.id]))
        .rejects.toThrow("Invalid approval transition");
      const send = (session: string, hash = gate.proposal_hash, decision = "APPROVED", idem = key) =>
        resolve(new Request(url, { method: "POST", headers: { cookie: session, "Idempotency-Key": idem },
          body: JSON.stringify({ decision, proposal_version: gate.proposal_version, proposal_hash: hash }),
        }), { params });
      expect((await send(other)).status).toBe(404);
      expect((await send(cookie, "0".repeat(64))).status).toBe(409);
      const logCount = async () => Number((await db.query(
        "SELECT count(*) FROM audit_logs WHERE batch_id=$1", [batch])).rows[0].count);
      const before = await logCount();
      if (gate.gate_type === "GATE_3_SKU_PRICING") {
        // Fail at the last write before COMMIT, after the pricing side effects.
        const failure = vi.spyOn(chain, "appendAuditChainLog").mockRejectedValueOnce(new Error("fixture"));
        try {
          expect((await send(cookie)).status).toBe(500);
        } finally {
          failure.mockRestore();
        }
        expect((await db.query("SELECT 1 FROM sku_price_updates WHERE batch_id=$1", [batch])).rowCount).toBe(0);
        expect((await read()).batch.status).toBe("WAITING_HITL");
        expect((await read()).hitl_approvals[2].decision).toBe("ACTIVE_PENDING");
        expect(await logCount()).toBe(before);
      }
      const delayed = preset === "standard" && gate.gate_type === "GATE_1_DISPUTE";
      const lock = await db.connect();
      try {
        if (delayed) {
          await lock.query("BEGIN");
          await lock.query("SELECT pg_advisory_xact_lock(hashtext($1))", [threadId]);
        }
        const competing = preset === "schema_drift";
        const keys = [key, competing ? randomUUID() : key];
        const responses = await Promise.all(keys.map(idem => send(cookie, undefined, "APPROVED", idem)));
        key = keys[responses.findIndex(r => r.status === 200)];
        expect(responses.map(r => r.status).sort()).toEqual(competing ? [200, 409] : [200, 200]);
        const outcomes = await Promise.all(responses.map(r => r.json()));
        expect(outcomes.filter(o => o.idempotent_replay === false)).toHaveLength(1);
        expect(outcomes.find(o => o.idempotent_replay === false).graph_resumed).toBe(!delayed);
        expect(await logCount()).toBe(before + 1);
      } finally {
        if (delayed) await lock.query("ROLLBACK");
        lock.release();
      }
      if (delayed) {
        const restored = await (await stream(req(), ctx)).text();
        expect(restored).toContain("GATE_2_TAX_PMK37");
        const { getCompiledGraph } = await import("@/lib/agent/graph");
        const snapshot = await getCompiledGraph().getState({ configurable: { thread_id: threadId } });
        expect(snapshot.next).toEqual(["hitl_gate_2_tax"]);
      }
      expect((await send(other)).status).toBe(404);
      expect((await send(cookie, undefined, "REJECTED")).status).toBe(409);
      expect((await send(cookie, undefined, "APPROVED", randomUUID())).status).toBe(409);
      expect((await (await send(cookie)).json()).idempotent_replay).toBe(true);
      expect((await download(req(other), { params })).status).toBe(404);
      expect((await download(req(), { params })).status).toBe(200);
    }
    const dispute = initial.hitl_approvals[0];
    const originalProfile = dispute.proposed_payload.store_profile;
    expect(originalProfile.store_name).toBe(initial.store_context.store_name);
    await db.query("UPDATE settlement_batches SET store_context = store_context || $2::jsonb WHERE id=$1",
      [batch, JSON.stringify({ store_name: "Changed after approval" })]);
    const updated = await read();
    expect(updated.store_context.store_name).not.toBe(originalProfile.store_name);
    expect(updated.hitl_approvals[0].final_payload.store_profile).toEqual(originalProfile);
    expect((await download(req(), { params: Promise.resolve({ approvalId: dispute.id }) })).status).toBe(200);
    const pricing = initial.hitl_approvals[2];
    const changed = await db.query("UPDATE sku_price_updates SET approved_price_idr=1 WHERE batch_id=$1", [batch]);
    if (changed.rowCount) {
      expect((await download(req(), { params: Promise.resolve({ approvalId: pricing.id }) })).status).toBe(409);
    }
    expect((await read()).batch.status).toBe("COMPLETED");
    expect((await (await verify(req())).json()).valid).toBe(true);
  } finally {
    await db.query("DELETE FROM settlement_batches WHERE id=$1", [batch]);
    for (const table of ["checkpoint_writes", "checkpoint_blobs", "checkpoints"]) {
      await db.query(`DELETE FROM ${table} WHERE thread_id=$1`, [threadId]);
    }
  }
}, 30000);
