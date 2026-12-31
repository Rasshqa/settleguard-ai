import "./test-db";
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { getPool, closePool } from "@/lib/db/pool";
import { POST as upload } from "@/app/api/v1/audits/upload/route";
import { GET as state } from "@/app/api/v1/audits/[threadId]/state/route";
import { GET as stream } from "@/app/api/v1/audits/[threadId]/stream/route";
import { POST as resolve } from "@/app/api/v1/hitl/[approvalId]/resolve/route";
import { GET as download } from "@/app/api/v1/documents/[approvalId]/download/route";
import { GET as logs } from "@/app/api/v1/audit-logs/route";
import { GET as verify } from "@/app/api/v1/audit-logs/verify/route";
import type { HitlApproval } from "@/lib/domain/types";

afterAll(closePool);
it.each(["standard", "schema_drift"])("isolates %s across the API", async preset => {
  const url = "http://localhost/api/v1/";
  const response = await upload(new Request(url, {
    method: "POST", headers: { "content-type": "application/json", "x-real-ip": randomUUID() },
    body: JSON.stringify({ use_demo: true, preset, store_context: { store_name: "IGNORED_SENTINEL" } }),
  }));
  expect(response.status).toBe(201);
  const { thread_id: threadId, batch_id: batch } = await response.json();
  const db = getPool();
  try {
    const header = response.headers.get("set-cookie");
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=strict/i);
    const cookie = header!.split(";")[0];
    const other = cookie.split("=")[0] + "=" + "b".repeat(64);
    const req = (value = cookie) => new Request(url + "?batch_id=" + batch, { headers: { cookie: value } });
    const ctx = { params: Promise.resolve({ threadId }) };
    for (const denied of [other, ""]) {
      expect((await stream(req(denied), ctx)).status).toBe(404);
      expect((await state(req(denied), ctx)).status).toBe(404);
      expect((await logs(req(denied))).status).toBe(404);
      expect((await verify(req(denied))).status).toBe(404);
    }
    const events = await (await stream(req(), ctx)).text();
    expect(events).not.toContain("event: error");
    const initial = await (await state(req(), ctx)).json();
    expect(JSON.stringify(initial)).not.toContain("IGNORED_SENTINEL");
    expect(initial.hitl_approvals).toHaveLength(3);
    for (const gate of initial.hitl_approvals as HitlApproval[]) {
      const params = Promise.resolve({ approvalId: gate.id });
      const key = randomUUID();
      const send = (session: string) =>
        resolve(new Request(url, { method: "POST", headers: { cookie: session, "Idempotency-Key": key },
          body: JSON.stringify({ decision: "APPROVED", proposal_hash: gate.proposal_hash, proposal_version: gate.proposal_version }),
        }), { params });
      expect((await send(other)).status).toBe(404);
      expect((await send(cookie)).status).toBe(200);
      expect((await send(other)).status).toBe(404);
      expect((await send("")).status).toBe(404);
      expect((await (await send(cookie)).json()).idempotent_replay).toBe(true);
      expect((await download(req(other), { params })).status).toBe(404);
      expect((await download(req(), { params })).status).toBe(200);
    }
    expect((await verify(req())).status).toBe(200);
    await db.query("UPDATE settlement_batches SET owner_hash=NULL WHERE id=$1", [batch]);
    expect((await state(req(), ctx)).status).toBe(404);
    expect((await state(req(""), ctx)).status).toBe(404);
  } finally {
    await db.query("DELETE FROM settlement_batches WHERE id=$1", [batch]);
  }
}, 30000);

it.each(["multipart/form-data", "application/json"])("blocks public non-presets %s", async type => {
  const result = await upload(new Request("http://localhost/", {
    method: "POST", headers: { "content-type": type },
    body: JSON.stringify({ preset: "custom_demo" }),
  }));
  expect(result.status).toBe(403);
});

it("rotates an unknown cookie and keeps a session issued for an existing batch", async () => {
  const launch = (cookie: string) => upload(new Request("http://localhost/api/v1/audits/upload", {
    method: "POST",
    headers: { cookie, "content-type": "application/json", "x-real-ip": randomUUID() },
    body: JSON.stringify({ use_demo: true, preset: "standard" }),
  }));
  const batches: string[] = [];
  try {
    const supplied = "sg=" + "a".repeat(64);
    const first = await launch(supplied);
    batches.push((await first.json()).batch_id);
    const issued = first.headers.get("set-cookie")?.split(";")[0];
    expect(issued).toMatch(/^sg=[a-f0-9]{64}$/);
    expect(issued).not.toBe(supplied);
    const second = await launch(issued!);
    const { batch_id, thread_id } = await second.json();
    batches.push(batch_id);
    expect(second.headers.has("set-cookie")).toBe(false);
    const context = { params: Promise.resolve({ threadId: thread_id }) };
    for (const [cookie, status] of [[issued!, 200], [supplied, 404]] as const) {
      const req = new Request("http://localhost/", { headers: { cookie } });
      expect((await state(req, context)).status).toBe(status);
    }
  } finally {
    await getPool().query("DELETE FROM settlement_batches WHERE id=ANY($1::uuid[])", [batches]);
  }
});
