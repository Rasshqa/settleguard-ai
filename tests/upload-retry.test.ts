import "./test-db";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as prepareSession } from "@/app/api/v1/audits/upload/session/route";
import { POST } from "@/app/api/v1/audits/upload/route";
import * as chain from "@/lib/audit/hash-chain";
import { closePool, getPool } from "@/lib/db/pool";
import { hashClientIp } from "@/lib/rate-limit";
import { ownerHash } from "@/lib/session";

const owners = new Set<string>();
let ip: string;

beforeEach(() => {
  ip = randomUUID();
});

function upload(cookie = "", key: string = randomUUID(), preset = "standard") {
  return POST(new Request("http://localhost/api/v1/audits/upload", {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json", "Idempotency-Key": key, "x-real-ip": ip },
    body: JSON.stringify({ use_demo: true, preset }),
  }));
}

async function session() {
  const response = await upload();
  expect(response.status).toBe(201);
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  const owner = ownerHash(cookie.split("=")[1])!;
  owners.add(owner);
  const { batch_id: seed } = await response.json();
  return { cookie, owner, seed };
}

async function effects(actor: Awaited<ReturnType<typeof session>>) {
  const { rows } = await getPool().query(
    `SELECT id, thread_id,
       (SELECT count(*)::int FROM audit_logs WHERE batch_id=b.id AND action_type='BATCH_CREATED') AS events,
       (SELECT count(*)::int FROM settlement_transactions WHERE batch_id=b.id) AS transactions
     FROM settlement_batches b WHERE owner_hash=$1 AND id<>$2`,
    [actor.owner, actor.seed]
  );
  return rows;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await getPool().query("DELETE FROM settlement_batches WHERE owner_hash=ANY($1::text[])", [[...owners]]);
  await getPool().query("DELETE FROM upload_sessions WHERE owner_hash=ANY($1::text[])", [[...owners]]);
  await getPool().query("DELETE FROM rate_limits WHERE ip_hash=$1", [hashClientIp(ip)]);
  owners.clear();
});
afterAll(closePool);

it("creates one batch and one initial event for concurrent retries", async () => {
  const actor = await session();
  const key = randomUUID();
  const responses = await Promise.all([upload(actor.cookie, key), upload(actor.cookie, key)]);
  const rows = await effects(actor);
  expect.soft(rows).toHaveLength(1);
  expect.soft(rows.reduce((sum, row) => sum + row.events, 0)).toBe(1);
  expect(responses.map(r => r.status).sort()).toEqual([200, 201]);
  const [first, second] = await Promise.all(responses.map(r => r.json()));
  expect(second.batch_id).toBe(first.batch_id);
  expect(second.thread_id).toBe(first.thread_id);
  expect(rows).toEqual([{
    id: first.batch_id, thread_id: first.thread_id, events: 1, transactions: first.total_orders,
  }]);
  expect((await chain.verifyAuditChain(first.batch_id)).valid).toBe(true);
});

it("rejects a different preset under the same key without writing a second batch", async () => {
  const actor = await session();
  const key = randomUUID();
  expect((await upload(actor.cookie, key)).status).toBe(201);
  expect.soft((await upload(actor.cookie, key, "schema_drift")).status).toBe(409);
  expect(await effects(actor)).toHaveLength(1);
});

it("replays a committed upload after a lost response", async () => {
  const actor = await session();
  const key = randomUUID();
  expect((await upload(actor.cookie, key)).status).toBe(201);
  const [original] = await effects(actor);
  const retry = await upload(actor.cookie, key);
  expect.soft(retry.status).toBe(200);
  expect.soft(await retry.json()).toMatchObject({ batch_id: original.id, thread_id: original.thread_id });
  expect(await effects(actor)).toEqual([original]);
});

it("scopes the same key to each session", async () => {
  const a = await session();
  const b = await session();
  const key = randomUUID();
  const first = await upload(a.cookie, key);
  const second = await upload(b.cookie, key);
  expect([first.status, second.status]).toEqual([201, 201]);
  const one = await first.json();
  const two = await second.json();
  expect(one.batch_id).not.toEqual(two.batch_id);
  expect(await effects(a)).toMatchObject([{ id: one.batch_id }]);
  expect(await effects(b)).toMatchObject([{ id: two.batch_id }]);
});

it("releases the key after an audit write failure and rolls back the batch", async () => {
  const actor = await session();
  const key = randomUUID();
  vi.spyOn(chain, "appendAuditChainLog").mockRejectedValueOnce(new Error("fixture"));
  expect((await upload(actor.cookie, key)).status).toBe(500);
  expect(await effects(actor)).toHaveLength(0);
  expect((await upload(actor.cookie, key)).status).toBe(201);
  expect(await effects(actor)).toMatchObject([{ events: 1 }]);
});

function prepare(cookie = "") {
  return prepareSession(new Request("http://localhost/api/v1/audits/upload/session", {
    method: "POST", headers: { cookie, "x-real-ip": ip },
  }));
}

it("keeps the first upload replayable before a session has any batches", async () => {
  const response = await prepare();
  expect(response.status).toBe(204);
  expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  const owner = ownerHash(cookie.split("=")[1])!;
  owners.add(owner);
  expect((await prepare(cookie)).headers.has("set-cookie")).toBe(false);
  const key = randomUUID();
  const pair = await Promise.all([upload(cookie, key), upload(cookie, key)]);
  expect(pair.map(r => r.status).sort()).toEqual([200, 201]);
  const original = await pair[0].json();
  expect(await pair[1].json()).toEqual(original);
  expect((await getPool().query("SELECT id FROM settlement_batches WHERE owner_hash=$1", [owner])).rows)
    .toEqual([{ id: original.batch_id }]);
});

it("returns the original receipt even after the auditor revises total_orders", async () => {
  const actor = await session();
  const key = randomUUID();
  const receipt = await (await upload(actor.cookie, key)).json();
  await getPool().query("UPDATE settlement_batches SET total_orders=0 WHERE id=$1", [receipt.batch_id]);
  expect(await (await upload(actor.cookie, key)).json()).toEqual(receipt);
  expect((await upload(actor.cookie, randomUUID())).status).toBe(201);
  expect(await effects(actor)).toHaveLength(2);
});

it.each(["", "has space", "x".repeat(129)])("rejects malformed key %s", async key => {
  const actor = await session();
  expect((await upload(actor.cookie, key)).status).toBe(400);
  expect(await effects(actor)).toHaveLength(0);
});

it("rotates an expired pre-upload cookie and never treats client input as an issued session", async () => {
  const supplied = "sg=" + "a".repeat(64);
  const response = await prepare(supplied);
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  expect(cookie).not.toBe(supplied);
  const owner = ownerHash(cookie.split("=")[1])!;
  owners.add(owner);
  await getPool().query("UPDATE upload_sessions SET expires_at=now() WHERE owner_hash=$1", [owner]);
  const replacement = await prepare(cookie);
  const fresh = replacement.headers.get("set-cookie")!.split(";")[0];
  owners.add(ownerHash(fresh.split("=")[1])!);
  expect(fresh).not.toBe(cookie);
  expect((await getPool().query("SELECT 1 FROM upload_sessions WHERE owner_hash=$1", [owner])).rowCount).toBe(0);
});

it("commits only the winner when two different presets race for a key", async () => {
  const actor = await session();
  const key = randomUUID();
  const results = await Promise.all([upload(actor.cookie, key), upload(actor.cookie, key, "schema_drift")]);
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  const winner = await results.find(r => r.status === 201)!.json();
  expect(await effects(actor)).toMatchObject([{ id: winner.batch_id, events: 1 }]);
});
