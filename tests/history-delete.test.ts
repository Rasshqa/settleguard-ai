import "./test-db";
import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, expect, it, vi } from "vitest";
import { z } from "zod";
import { closePool, getPool } from "@/lib/db/pool";
import { merchantCookie, ownerHash, sessionHash, storeActor, storeScope } from "@/lib/session";
import { AccessError, readJson, transaction } from "@/lib/merchant/http";
import { appendAuditChainLog, verifyAuditChain, SettlementBatchNotFoundError } from "@/lib/audit/hash-chain";

const db = getPool();
afterAll(closePool);
const command = z.object({
  store: z.string().uuid(), batch: z.string().uuid(), confirm: z.string(),
}).strict().refine(x => x.confirm === "HAPUS " + x.batch);

// Test-only contract. No route or scheduler: ADR 0006 does not authorize erasure yet.
async function erase(client: PoolClient, request: Request) {
  if (request.method !== "POST") throw new AccessError(405);
  const { store, batch } = await readJson(request, command);
  const actor = await storeActor(sessionHash(request), "read", client);
  if (actor?.role !== "Owner" || actor.store_id !== store) throw new AccessError(403);
  const scope = storeScope(actor.store_id);
  const { rows: [target] } = await client.query(
    `SELECT thread_id, status FROM settlement_batches
     WHERE id=$1 AND store_id=$2 AND owner_hash=$3 FOR UPDATE`, [batch, store, scope]);
  // Same result for replay, missing and foreign IDs. Never guess an orphan thread.
  if (!target) throw new AccessError(404);
  if (!["COMPLETED", "FAILED"].includes(target.status)) throw new AccessError(409);
  const thread = [target.thread_id];
  // Same nonblocking lock as SSE and reconcileGates, even after status changes.
  const lock = await client.query("SELECT pg_try_advisory_xact_lock(hashtext($1)) AS held", thread);
  if (!lock.rows[0].held) throw new AccessError(409);

  // The two secondary FKs can otherwise cascade across inconsistent legacy batches.
  await client.query("SELECT id FROM hitl_approvals WHERE batch_id=$1 FOR UPDATE", [batch]);
  await client.query("SELECT id FROM settlement_transactions WHERE batch_id=$1 FOR UPDATE", [batch]);
  const foreign = await client.query(
    `SELECT 1 FROM sku_price_updates p JOIN hitl_approvals a ON a.id=p.approval_id
       WHERE a.batch_id=$1 AND p.batch_id<>$1
     UNION ALL SELECT 1 FROM audit_findings f JOIN settlement_transactions t ON t.id=f.transaction_id
       WHERE t.batch_id=$1 AND f.batch_id<>$1 LIMIT 1`, [batch]);
  if (foreign.rowCount) throw new AccessError(409);

  // PostgresSaver.deleteThread opens another transaction. Keep v5 rows on this client.
  await client.query("DELETE FROM checkpoint_writes WHERE thread_id=$1", thread);
  await client.query("DELETE FROM checkpoint_blobs WHERE thread_id=$1", thread);
  await client.query("DELETE FROM checkpoints WHERE thread_id=$1", thread);
  const removed = await client.query(
    "DELETE FROM settlement_batches WHERE id=$1 AND store_id=$2 AND owner_hash=$3 AND thread_id=$4",
    [batch, store, scope, target.thread_id]);
  if (removed.rowCount !== 1) throw new Error("Batch changed");
  return 204;
}

it("isolates terminal deletion, retries, graph locks, rollback and audit evidence", async () => {
  const origin = "https://localhost";
  vi.stubEnv("MERCHANT_ORIGIN", origin);
  const user = randomUUID(), store = randomUUID(), other = randomUUID();
  const token = randomBytes(32).toString("hex"), hash = ownerHash(token);
  const done = randomUUID(), failed = randomUUID(), foreign = randomUUID(), active = randomUUID();
  const orphan = randomUUID(), threads = [done, failed, foreign, active, orphan].map(id => "fixture-" + id);
  const request = (batch: string, patch = {}, source = origin) => new Request(origin, {
    method: "POST", headers: { origin: source, cookie: merchantCookie + "=" + token, "content-type": "application/json" },
    body: JSON.stringify({ store, batch, confirm: "HAPUS " + batch, ...patch }),
  });
  const run = (req: Request) => transaction(client => erase(client, req))
    .catch(error => { if (error instanceof AccessError) return error.status; throw error; });
  const layers = ["checkpoints", "checkpoint_blobs", "checkpoint_writes"];
  const counts = (id: string) => Promise.all(layers.map(async table =>
    (await db.query(`SELECT 1 FROM ${table} WHERE thread_id=$1`, ["fixture-" + id])).rowCount));
  try {
    await db.query("INSERT INTO merchant_users(id,email,verified_at) VALUES ($1,$2,now())", [user,user+"@example.test"]);
    await db.query("INSERT INTO merchant_stores(id,name) VALUES ($1,'One'),($2,'Two')", [store,other]);
    await db.query("INSERT INTO store_memberships VALUES ($1,$3,'Owner'),($2,$3,'Owner')", [store,other,user]);
    await db.query("INSERT INTO merchant_sessions VALUES ($1,$2,$3,now()+interval '1 hour')", [hash,user,store]);
    for (const [id, shop, status] of [[done,store,"COMPLETED"], [failed,store,"FAILED"],
      [foreign,other,"COMPLETED"], [active,store,"PROCESSING"]]) {
      await db.query(`INSERT INTO settlement_batches(id,thread_id,store_id,owner_hash,store_name,marketplace,file_name,status)
        VALUES ($1,$2,$3,$4,'Test','shopee','demo.csv',$5)`, [id,"fixture-"+id,shop,storeScope(shop),status]);
      await appendAuditChainLog(id, "AGENT_NODE", "BATCH_CREATED", {});
    }
    for (const thread of threads) {
      for (const ns of ["", "child"]) {
        await db.query("INSERT INTO checkpoints(thread_id,checkpoint_ns,checkpoint_id,checkpoint) VALUES ($1,$2,'1','{}')", [thread,ns]);
        await db.query("INSERT INTO checkpoint_blobs(thread_id,checkpoint_ns,channel,version,type) VALUES ($1,$2,'a','1','json')", [thread,ns]);
        await db.query("INSERT INTO checkpoint_writes(thread_id,checkpoint_ns,checkpoint_id,task_id,idx,channel,blob) VALUES ($1,$2,'1','task',0,'a','x')", [thread,ns]);
      }
    }
    const approval = randomUUID();
    await db.query(`INSERT INTO hitl_approvals(id,batch_id,thread_id,gate_type,proposed_payload,decision)
      VALUES ($1,$2,$3,'GATE_3_SKU_PRICING','{}','APPROVED')`, [approval,done,threads[0]]);
    const price = (id: string) => db.query(`INSERT INTO sku_price_updates(batch_id,approval_id,sku_code,
      current_price_idr,cogs_idr,current_margin_bps,recommended_price_idr,approved_price_idr,projected_margin_bps)
      VALUES ($1,$2,$3,100,50,5000,110,110,5454) RETURNING id`, [id,approval,id]);
    const invalid = await price(foreign);
    expect(await run(request(done))).toBe(409);
    expect((await db.query("DELETE FROM sku_price_updates WHERE id=$1", [invalid.rows[0].id])).rowCount).toBe(1);
    await price(done);
    const tx = randomUUID();
    await db.query(`INSERT INTO settlement_transactions(id,batch_id,marketplace,order_id,sku_code,tx_date,
      quantity,gross_amount_idr,admin_fee_idr,shipping_charged_idr,net_payout_idr)
      VALUES ($1,$2,'shopee','order','sku','2026-01-01',1,100,10,0,90)`, [tx,done]);
    const finding = (id: string) => db.query(`INSERT INTO audit_findings(batch_id,transaction_id,finding_type,
      expected_amount_idr,actual_amount_idr,discrepancy_idr,details)
      VALUES ($1,$2,'ADMIN_DISCOUNT_MISSING',5,10,5,'{}') RETURNING id`, [id,tx]);
    const linked = await finding(foreign);
    expect(await run(request(done))).toBe(409);
    expect((await db.query("DELETE FROM audit_findings WHERE id=$1 RETURNING transaction_id",
      [linked.rows[0].id])).rows[0].transaction_id).toBe(tx);
    await finding(done);
    expect(await run(request(done, {}, "https://other.example.test"))).toBe(403);
    expect(await run(request(done, { confirm: "HAPUS " + failed }))).toBe(400);
    expect(await run(request(done, { thread_id: threads[2] }))).toBe(400);
    expect(await run(request(foreign))).toBe(404);
    expect(await run(request(foreign, { store: other }))).toBe(403);
    expect(await run(request(orphan))).toBe(404);
    for (const role of ["Viewer", "Accountant", "Owner"]) {
      await db.query("UPDATE store_memberships SET role=$1 WHERE user_id=$2 AND store_id=$3", [role,user,store]);
      if (role !== "Owner") expect(await run(request(done))).toBe(403);
    }
    expect(await run(request(active))).toBe(409);
    await db.query("UPDATE settlement_batches SET status='WAITING_HITL' WHERE id=$1", [active]);
    expect(await run(request(active))).toBe(409);
    await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [threads[0]]);
      expect(await run(request(done))).toBe(409);
    });
    await expect(transaction(async client => {
      await erase(client, request(done));
      throw new Error("simulated failure before commit");
    })).rejects.toThrow("simulated failure");
    expect(await counts(done)).toEqual([2,2,2]);
    expect((await verifyAuditChain(done)).valid).toBe(true);
    expect((await db.query("SELECT 1 FROM sku_price_updates WHERE batch_id=$1", [done])).rowCount).toBe(1);
    expect((await Promise.all([run(request(done)),run(request(done))])).sort()).toEqual([204,404]);
    expect(await run(request(done))).toBe(404);
    expect(await run(request(failed))).toBe(204);
    for (const id of [done,failed]) {
      expect(await counts(id)).toEqual([0,0,0]);
      await expect(verifyAuditChain(id)).rejects.toBeInstanceOf(SettlementBatchNotFoundError);
      for (const table of ["audit_logs","hitl_approvals","sku_price_updates","settlement_transactions","audit_findings"]) {
        expect((await db.query(`SELECT 1 FROM ${table} WHERE batch_id=$1`, [id])).rowCount).toBe(0);
      }
    }
    await db.query("UPDATE merchant_sessions SET expires_at=now(),store_id=$1 WHERE token_hash=$2", [other,hash]);
    expect(await run(request(foreign, { store: other }))).toBe(403);
    for (const id of [foreign,active,orphan]) expect(await counts(id)).toEqual([2,2,2]);
    expect((await verifyAuditChain(foreign)).valid).toBe(true);
  } finally {
    for (const table of layers) await db.query(`DELETE FROM ${table} WHERE thread_id=ANY($1)`, [threads]);
    await db.query("DELETE FROM settlement_batches WHERE store_id IN ($1,$2)", [store,other]);
    await db.query("DELETE FROM merchant_users WHERE id=$1", [user]);
    await db.query("DELETE FROM merchant_stores WHERE id IN ($1,$2)", [store,other]);
    vi.unstubAllEnvs();
  }
});
