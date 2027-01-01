import "./test-db";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { closePool, getPool } from "@/lib/db/pool";
import { history } from "@/lib/merchant/history";
import { ownerHash } from "@/lib/session";

const db = getPool();
afterAll(closePool);

it("reads only active merchant history, including older batches with tied timestamps", async () => {
  vi.stubEnv("MERCHANT_ORIGIN", "https://localhost");
  const user = randomUUID(), store = randomUUID(), other = randomUUID();
  const token = () => ownerHash(randomBytes(32).toString("hex"))!;
  const hash = token(), demo = token();
  try {
    await db.query("INSERT INTO merchant_users(id,email,verified_at) VALUES ($1,$2,now())", [user, user+"@example.test"]);
    await db.query("INSERT INTO merchant_stores(id,name) VALUES ($1,'One'),($2,'Two')", [store, other]);
    await db.query("INSERT INTO store_memberships VALUES ($1,$3,'Owner'),($2,$3,'Viewer')", [store, other, user]);
    await db.query("INSERT INTO merchant_sessions(token_hash,user_id,store_id,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')", [hash,user,store]);
    const insert = async (shop: string | null, count: number) => (await db.query(
      `INSERT INTO settlement_batches(thread_id,store_name,marketplace,file_name,store_id,owner_hash,status,created_at)
       SELECT gen_random_uuid()::text,'Sample','shopee','sensitive.csv',$1,$2,
              CASE WHEN i=1 THEN 'FAILED' ELSE 'COMPLETED' END,'2024-01-01'
       FROM generate_series(1,$3::int) i RETURNING id`, [shop,shop ? "store:"+shop : demo,count])).rows;
    const own = await insert(store,12);
    const [foreign] = await insert(other,1);
    const [anonymous] = await insert(null,1);
    await db.query("INSERT INTO upload_sessions VALUES ($1,now()-interval '1 day')", [demo]);
    expect(await history(demo,{store})).toBeNull();
    expect(await history(null,{store})).toBeNull();
    expect(await history(hash,{store:other})).toBeNull();
    for (const batch of [foreign.id, anonymous.id, randomUUID(), "old-thread", "", [own[0].id]]) {
      expect(await history(hash,{store,batch})).toBeNull();
      expect(await history(hash,{store,before:batch})).toBeNull();
    }
    for (const query of [{limit:500}, {status:"ANY"}, {status:["FAILED"]}, {batch:own[0].id,status:"FAILED"}]) {
      expect(await history(hash,{store,...query})).toBeNull();
    }
    for (const role of ["Owner", "Accountant", "Viewer"]) {
      await db.query("UPDATE store_memberships SET role=$1 WHERE store_id=$2 AND user_id=$3",[role,store,user]);
      const first = await history(hash,{store});
      expect(first?.rows).toHaveLength(10);
      expect(JSON.stringify(first)).not.toContain("sensitive.csv");
      const last = await history(hash,{store,before:first?.next});
      expect(last?.next).toBeUndefined();
      expect([...first!.rows,...last!.rows].map(r => r.id)).toEqual(own.map(r => r.id).sort().reverse());
      const failed = await history(hash,{store,status:"FAILED"});
      expect(failed?.rows).toHaveLength(1);
      expect((await history(hash,{store,batch:own[0].id}))?.rows[0].id).toBe(own[0].id);
    }
    await db.query("UPDATE merchant_sessions SET store_id=$1 WHERE token_hash=$2",[other,hash]);
    expect(await history(hash,{store,batch:own[0].id})).toBeNull();
    expect((await history(hash,{store:other}))?.rows[0].id).toBe(foreign.id);
    await db.query("UPDATE merchant_sessions SET expires_at=now() WHERE token_hash=$1",[hash]);
    expect(await history(hash,{store:other})).toBeNull();
  } finally {
    await db.query("DELETE FROM settlement_batches WHERE store_id IN ($1,$2) OR owner_hash=$3",[store,other,demo]);
    await db.query("DELETE FROM upload_sessions WHERE owner_hash=$1",[demo]);
    await db.query("DELETE FROM merchant_users WHERE id=$1",[user]);
    await db.query("DELETE FROM merchant_stores WHERE id IN ($1,$2)",[store,other]);
    vi.unstubAllEnvs();
  }
});
