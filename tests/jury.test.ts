import "./test-db";
import { afterAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { POST as issue } from "@/app/api/v1/jury/route";
import { POST as upload } from "@/app/api/v1/audits/upload/route";
import { GET as stores } from "@/app/api/v1/stores/route";
import { GET as state } from "@/app/api/v1/audits/[threadId]/state/route";
import * as rate from "@/lib/rate-limit";
import { requestScope } from "@/lib/session";
import { activeJury, budget } from "@/lib/demo/jury-session";
import { getPool, closePool } from "@/lib/db/pool";

const base = "https://jury.example.test";
process.env.MERCHANT_ORIGIN = base;
const owners: string[] = [];
afterAll(async () => {
  await getPool().query("DELETE FROM settlement_batches WHERE owner_hash=ANY($1::text[])", [owners]);
  for (const owner of owners) await getPool().query(
    "DELETE FROM upload_sessions WHERE owner_hash=$1 OR owner_hash LIKE $2", [owner, "receipt:" + owner + ":%"]);
  await closePool();
});
function start(format: string, scenario: string, origin = base) {
  return issue(new Request(base + "/?scenario=" + scenario + "&format=" + format, {method:"POST", headers:{origin}}));
}
async function sample(format = "csv", scenario = "normal") {
  const res = await start(format, scenario);
  expect(res.status).toBe(200);
  const cookie = res.headers.get("set-cookie")!.split(";")[0];
  const owner = (await activeJury(cookie.split("=")[1]))!;
  owners.push(owner);
  const files: string[] = await res.json();
  function send(actor = cookie, origin = base, extra = "") {
    const body = new FormData();
    body.set("format", format);
    files.forEach((f,i) => body.set(i ? "release_file" : "file", new Blob([Uint8Array.from(Buffer.from(f,"base64")),extra]),"ignored"));
    return upload(new Request(base, {method:"POST", headers:{origin,cookie:actor,"x-jury":"1","x-real-ip":randomUUID()},body}));
  }
  return {cookie,owner,send};
}
it("isolates sessions, rejects foreign origin, edited bytes, excessive size and concurrent replay", async () => {
  expect((await start("csv","normal","null")).status).toBe(403);
  const a = await sample(), b = await sample();
  expect(a.owner).not.toEqual(b.owner);
  expect(await requestScope(new Request(base,{headers:{cookie:a.cookie, origin:"https://other.test"}}),"prepare")).toBeNull();
  expect((await stores(new Request(base,{headers:{cookie:a.cookie}}))).status).toBe(401);
  expect((await a.send(b.cookie)).status).toBe(403);
  expect((await a.send(a.cookie,"https://other.test")).status).toBe(403);
  expect((await a.send(a.cookie,base,"edit")).status).toBe(403);
  expect((await a.send(a.cookie,base,"a".repeat(65536))).status).toBe(413);
  const results = await Promise.all([a.send(), a.send()]);
  expect(results.map(r=>r.status).sort()).toEqual([201,403]);
  const {thread_id:threadId,total_orders} = await results.find(r=>r.status===201)!.json();
  expect(total_orders).toBe(2);
  const read = (cookie:string) => state(new Request(base,{headers:{cookie}}),{params:Promise.resolve({threadId})});
  expect((await read(a.cookie)).status).toBe(200);
  expect((await read(b.cookie)).status).toBe(404);
  await getPool().query("UPDATE upload_sessions SET expires_at=now() WHERE owner_hash=ANY($1::text[])",[[a.owner,b.owner]]);
  expect((await read(a.cookie)).status).toBe(404);
  expect((await b.send()).status).toBe(403);
});
it.each(["csv","tsv","xlsx"])("checks %s payout exactly and stops before batch", async format=>{
  const s = await sample(format,"gap");
  const result = await s.send();
  expect(result.status).toBe(200);
  expect((await result.json()).reconciliation.differences).toMatchObject([{expected:43999,payout:43998,payoutDelta:-1}]);
  expect((await getPool().query("SELECT 1 FROM settlement_batches WHERE owner_hash=$1",[s.owner])).rowCount).toBe(0);
});
it("bounds concurrent attempts per guest",async()=>{
  const owner = randomUUID();
  expect((await Promise.all(Array.from({length:11},()=>budget("upload",owner)))).filter(Boolean)).toHaveLength(10);
});
it("caps global package generation even when sessions rotate", async () => {
  const window = new Date("2001-02-03T04:00:00Z");
  const spy = vi.spyOn(rate, "getHourlyWindowStart").mockReturnValue(window);
  try {
    const results = await Promise.all(Array.from({length:181},()=>budget("package",randomUUID())));
    expect(results.filter(Boolean)).toHaveLength(180);
  } finally {
    spy.mockRestore();
    await getPool().query("DELETE FROM rate_limits WHERE window_start=$1",[window]);
  }
});
