import sharp from "sharp";
import "./test-db";
import { digest } from "@/lib/hitl/proposal";
import { revisionContent } from "@/lib/hitl/canonical";
import { simulationProfile } from "@/lib/merchant/simulation-profile";
import { POST as initiateUpload } from "@/app/api/v1/audits/upload/session/route";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { closePool, getPool } from "@/lib/db/pool";
import { POST as auth, GET as me } from "@/app/api/v1/auth/route";
import { POST as stores, GET as listStores } from "@/app/api/v1/stores/route";
import { POST as upload } from "@/app/api/v1/audits/upload/route";
import { GET as state } from "@/app/api/v1/audits/[threadId]/state/route";
import { GET as stream } from "@/app/api/v1/audits/[threadId]/stream/route";
import { POST as resolve } from "@/app/api/v1/hitl/[approvalId]/resolve/route";
import { GET as download } from "@/app/api/v1/documents/[approvalId]/download/route";
import { GET as logs } from "@/app/api/v1/audit-logs/route";
import { GET as verify } from "@/app/api/v1/audit-logs/verify/route";

const origin = "http://localhost";
const run = randomUUID();
const mail = new Map<string, string>();
const secret = () => randomUUID() + randomUUID();
const email = (actor: string) => actor + "-" + run + "@example.test";
const db = getPool();

function req(cookie = "", body?: object, extra = {}, query = "") {
  return new Request(origin + "/api/v1/" + query, {
    method: body ? "POST" : "GET",
    headers: { cookie, origin, "x-real-ip": randomUUID(), "content-type": "application/json", ...extra },
    body: body && JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("MERCHANT_ORIGIN", origin);
  vi.stubEnv("MERCHANT_MAIL_URL", "https://mail.example.test/send");
  vi.stubEnv("MERCHANT_MAIL_KEY", randomUUID());
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (url !== process.env.MERCHANT_MAIL_URL) throw Error("No live calls");
    const message = JSON.parse(String(init.body));
    mail.set(message.email, message.token);
    return new Response(null, { status: 202 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(async () => {
  await db.query("DELETE FROM settlement_batches WHERE store_id IN (SELECT id FROM merchant_stores WHERE name LIKE $1)", ["%" + run]);
  await db.query("DELETE FROM merchant_stores WHERE name LIKE $1", ["%" + run]);
  await db.query("DELETE FROM merchant_users WHERE email LIKE $1", ["%" + run + "@example.test"]);
  await closePool();
});

function cookieOf(r: Response) {
  expect(r.headers.get("set-cookie")).toMatch(/HttpOnly/i);
  return r.headers.get("set-cookie")!.split(";")[0];
}

async function registered(label: string) {
  const address = email(label);
  const password = secret();
  expect((await auth(req("", { action: "register", email: address }))).status).toBe(202);
  const token = mail.get(address)!;
  expect((await auth(req("", { action: "verify", token, password }))).status).toBe(204);
  const login = await auth(req("", { action: "login", email: address, password }));
  expect(login.status).toBe(200);
  return cookieOf(login);
}

it("requires verification and makes recovery single-use, revoking all old sessions", async () => {
  const address = email("reset");
  const password = secret();
  const first = await auth(req("", { action: "register", email: address }));
  const token = mail.get(address)!;
  expect(token).toBeTruthy();
  expect(await first.text()).not.toContain(token);
  const signIn = () => auth(req("", { action: "login", email: address, password }));
  expect((await signIn()).status).toBe(401);
  const verifyEmail = () => auth(req("", { action: "verify", token, password }));
  expect((await verifyEmail()).status).toBe(204);
  expect((await verifyEmail()).status).toBe(400);
  const old = cookieOf(await signIn());
  const second = cookieOf(await signIn());
  expect(second).not.toBe(old);
  expect((await me(req(old))).status).toBe(200);
  expect((await auth(req("", { action: "forgot", email: address }))).status).toBe(202);
  const nextPassword = secret();
  const reset = () => auth(req("", { action: "reset", token: mail.get(address), password: nextPassword }));
  expect((await verifyEmail()).status).toBe(400);
  expect((await Promise.all([reset(), reset()])).map(r => r.status).sort()).toEqual([204, 400]);
  for (const cookie of [old, second]) expect((await me(req(cookie))).status).toBe(401);
  expect((await signIn()).status).toBe(401);
  const fresh = cookieOf(await auth(req("", { action: "login", email: address, password: nextPassword })));
  expect((await auth(req(fresh, { action: "logout" }))).status).toBe(204);
  expect((await me(req(fresh))).status).toBe(401);
  const another = () => auth(req("", { action: "login", email: address, password: nextPassword }));
  const sessions = [cookieOf(await another()), cookieOf(await another())];
  expect((await auth(req(sessions[0], { action: "logout_all" }))).status).toBe(204);
  for (const session of sessions) expect((await me(req(session))).status).toBe(401);
}, 30000);

it("separates Owner, Accountant and Viewer across two stores, API, SSE, documents and replay", async () => {
  const a = await registered("a");
  const b = await registered("b");
  const c = await registered("c");
  const create = async (actor: string, label: string) => {
    const res = await stores(req(actor, { action: "create", name: label + run }));
    expect(res.status).toBe(201);
    return (await res.json()).store_id as string;
  };
  const one = await create(a, "A");
  const two = await create(b, "B");
  const grant = (actor: string, store_id: string, member: string, role: string) =>
    stores(req(actor, { action: "grant", store_id, email: email(member), role }));
  const select = (actor: string, store_id: string) => stores(req(actor, { action: "select", store_id }));
  expect((await select(c, one)).status).toBe(404);
  expect((await grant(a, one, "b", "Accountant")).status).toBe(204);
  expect((await grant(a, one, "c", "Viewer")).status).toBe(204);
  expect((await grant(b, two, "a", "Viewer")).status).toBe(204);
  expect((await grant(c, one, "c", "Owner")).status).toBe(404);
  expect((await grant(b, one, "c", "Owner")).status).toBe(404);
  expect((await grant(a, one, "a", "Viewer")).status).toBe(409);
  const key = randomUUID();
  const prepare = (actor: string) => upload(req(actor, { use_demo: true, preset: "standard" }, { "Idempotency-Key": key }));
  const batchB = await prepare(b);
  expect(batchB.status).toBe(201);
  const other = await batchB.json();
  expect((await select(b, one)).status).toBe(204);
  expect((await select(c, one)).status).toBe(204);
  expect((await prepare(c)).status).toBe(403);
  const membership = async (actor: string) => (await (await listStores(req(actor))).json()).stores;
  expect(await membership(c)).toEqual([{ id: one, name: "A" + run, role: "Viewer" }]);
  expect(await membership(b)).toHaveLength(2);
  const batchA = await prepare(b);
  expect(batchA.status).toBe(201);
  const data = await batchA.json();
  expect(data.batch_id).not.toEqual(other.batch_id);
  const ctx = { params: Promise.resolve({ threadId: data.thread_id }) };
  const dirB = { params: Promise.resolve({ threadId: other.thread_id }) };
  expect((await grant(b, two, "c", "Viewer")).status).toBe(404);
  expect((await state(req(b), dirB)).status).toBe(404);
  expect((await state(req(a), dirB)).status).toBe(404);
  expect((await stream(req(c), ctx)).status).toBe(404);
  const live = await stream(req(b), ctx);
  expect(live.status).toBe(200);
  expect(await live.text()).not.toContain("event: error");
  const result = await (await state(req(c), ctx)).json();
  const gate = result.hitl_approvals[0];
  const params = { params: Promise.resolve({ approvalId: gate.id }) };
  const decision = (actor: string, action = "APPROVED") => resolve(req(actor, {
    decision: action, proposal_hash: gate.proposal_hash, proposal_version: gate.proposal_version,
  }, { "Idempotency-Key": key }), params);
  const demo = await prepare("");
  const demoCookie = cookieOf(demo);
  const demoBatch = await demo.json();
  try {
    expect((await state(req(a), { params: Promise.resolve({ threadId: demoBatch.thread_id }) })).status).toBe(404);
    for (const denied of [c, b, demoCookie, ""]) {
      expect((await decision(denied)).status).toBe(404);
      expect((await decision(denied, "REJECTED")).status).toBe(404);
      const attempt = await resolve(req(denied, {
        decision: "EDITED", proposal_hash: gate.proposal_hash, proposal_version: gate.proposal_version,
        revision_hash: "0".repeat(64), edited_payload: { narrative_text: "Draf sintetis" },
      }, { "Idempotency-Key": randomUUID(), "x-role": "Owner" }), params);
      expect(attempt.status).toBe(404);
    }
    expect((await grant(a, one, "b", "Viewer")).status).toBe(204);
    expect((await prepare(b)).status).toBe(403);
    expect((await stream(req(b), ctx)).status).toBe(404);
    expect((await state(req(b), ctx)).status).toBe(200);
    const attempt = (patch: object, source = origin) => resolve(req(a, {
      decision: "APPROVED", proposal_hash: gate.proposal_hash, proposal_version: gate.proposal_version,
      ...patch,
    }, { "Idempotency-Key": randomUUID(), origin: source }), params);
    for (const source of ["", "https://other.example.test"]) expect((await attempt({}, source)).status).toBe(403);
    expect((await attempt({ proposal_version: gate.proposal_version + 1 })).status).toBe(409);
    expect((await attempt({ proposal_hash: "0".repeat(64) })).status).toBe(409);
    expect((await attempt({ decision: "EDITED", edited_payload: { narrative_text: "Uji revisi" },
      revision_hash: "0".repeat(64) })).status).toBe(409);
    expect((await download(req(a), params)).status).toBe(409);
    expect((await decision(a)).status).toBe(200);
    expect((await decision(b)).status).toBe(404);
    expect((await download(req(c), params)).status).toBe(200);
    const check = async (actor: string, status: number) => {
      const logReq = req(actor, undefined, {}, "audit-logs?batch_id=" + data.batch_id);
      expect((await logs(logReq)).status).toBe(status);
      expect((await verify(logReq)).status).toBe(status);
      expect((await state(req(actor), ctx)).status).toBe(status);
      expect((await download(req(actor), params)).status).toBe(status);
    };
    await check(c, 200);
    await check(demoCookie, 404);
    await check(demoCookie + "; " + c.split("=")[0] + "=" + "c".repeat(64), 404);
    expect((await state(req(demoCookie + "; " + c), { params: Promise.resolve({ threadId: demoBatch.thread_id }) })).status).toBe(404);
    await check(demoCookie + "; " + c, 200);
    expect((await select(a, two)).status).toBe(204);
    await check(a, 404);
    expect((await decision(a)).status).toBe(404);
    expect((await prepare(a)).status).toBe(403);
    expect((await state(req(a), dirB)).status).toBe(200);
    expect((await select(a, one)).status).toBe(204);
    expect((await (await decision(a)).json()).idempotent_replay).toBe(true);
    expect((await stores(req(a, { action: "revoke", store_id: one, email: email("b") }))).status).toBe(204);
    await check(b, 404);
    expect(await membership(b)).toEqual([{ id: two, name: "B" + run, role: "Owner" }]);
    expect((await prepare(b)).status).toBe(403);
    expect((await select(b, one)).status).toBe(404);
    expect((await select(b, two)).status).toBe(204);
    expect((await state(req(b), dirB)).status).toBe(200);
  } finally {
    await db.query("DELETE FROM settlement_batches WHERE id=$1", [demoBatch.batch_id]);
  }
}, 45000);

it("requires a live session and blocks forged roles, expired tokens and cross-origin writes", async () => {
  const address = email("expired");
  const body = { action: "register", email: address };
  expect((await auth(req("", body, { origin: "https://other.example.test" }))).status).toBe(403);
  expect((await auth(req("", { ...body, role: "Owner" }))).status).toBe(400);
  expect((await auth(req("", body))).status).toBe(202);
  const token = mail.get(address)!;
  await db.query("UPDATE merchant_challenges SET expires_at=now() WHERE user_id=(SELECT id FROM merchant_users WHERE email=$1)", [address]);
  expect((await auth(req("", { action: "verify", token, password: secret() }))).status).toBe(400);
  const actor = await registered("expired");
  expect((await stores(req(actor, { action: "create", name: run, role: "Owner" }))).status).toBe(400);
  expect((await stores(req(actor, { action: "create", name: run }, { origin: "https://other.example.test" }))).status).toBe(403);
  await db.query("UPDATE merchant_sessions SET expires_at=now() WHERE user_id=(SELECT id FROM merchant_users WHERE email=$1)", [address]);
  expect((await me(req(actor))).status).toBe(401);
  expect((await stores(req(actor, { action: "create", name: run }))).status).toBe(401);
  const denied = await upload(req(actor, { use_demo: true, preset: "standard" }));
  expect(denied.status).toBe(403);
  vi.stubEnv("MERCHANT_ORIGIN", "");
  expect((await auth(req("", body))).status).toBe(503);
});

it("verifies a signed Google stub, state, PKCE and nonce and refuses unverified identities", async () => {
  vi.stubEnv("MERCHANT_GOOGLE_ID", "local-client");
  vi.stubEnv("MERCHANT_GOOGLE_SECRET", secret());
  const { POST: begin } = await import("@/app/api/v1/auth/google/route");
  const { GET: finish } = await import("@/app/api/v1/auth/google/callback/route");
  const { SignJWT, generateKeyPair, exportJWK } = await import("jose");
  const { createHash } = await import("node:crypto");
  const pair = await generateKeyPair("RS256");
  const publicKey = await exportJWK(pair.publicKey);
  const address = email("oidc");
  const subject = randomUUID();
  expect((await begin(req("", {}, { origin: "https://other.example.test" }))).status).toBe(403);
  const start = await begin(req("", {}));
  expect(start.status).toBe(200);
  const args = new URL((await start.json()).url).searchParams;
  const cookie = cookieOf(start);
  const state = args.get("state");
  const nonce = args.get("nonce");
  expect(state).toBeTruthy();
  expect(nonce).toBeTruthy();
  const callback = (stateValue: string) => finish(new Request(args.get("redirect_uri")! +
    "?code=synthetic&state=" + stateValue, { headers: { cookie } }));
  expect((await callback(randomUUID())).status).toBe(400);
  let verified = false;
  let audience = "local-client";
  let currentNonce = nonce;
  let challenge: string | undefined;
  let codeUsed = false;
  let expired = true;
  const fakeGoogle = vi.fn(async (url: URL | string, init: RequestInit) => {
    if (String(url) === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [{ ...publicKey, alg: "RS256", kid: "fixture" }] });
    }
    if (String(url) !== "https://oauth2.googleapis.com/token") throw Error("No live calls");
    const form = init.body as URLSearchParams;
    challenge = createHash("sha256").update(form.get("code_verifier")!).digest("base64url");
    if (codeUsed) return new Response(null, { status: 400 });
    const id_token = await new SignJWT({ email: address, email_verified: verified, hd: "example.test", nonce: currentNonce })
      .setIssuer("https://accounts.google.com").setSubject(subject).setAudience(audience)
      .setProtectedHeader({ alg: "RS256", kid: "fixture" })
      .setIssuedAt().setExpirationTime(expired ? 1 : "2m").sign(pair.privateKey);
    return Response.json({ id_token });
  });
  vi.stubGlobal("fetch", fakeGoogle);
  verified = true;
  expect((await callback(state!)).status).toBe(401);
  expired = false;
  verified = false;
  expect((await callback(state!)).status).toBe(401);
  verified = true;
  audience = "unrelated-client";
  expect((await callback(state!)).status).toBe(401);
  audience = "local-client";
  currentNonce = randomUUID();
  expect((await callback(state!)).status).toBe(401);
  currentNonce = nonce;
  const success = await callback(state!);
  expect(challenge).toBe(args.get("code_challenge"));
  expect(success.status).toBe(200);
  expect((await (await me(req(cookieOf(success)))).json()).email).toEqual(address);
  codeUsed = true;
  expect((await callback(state!)).status).toBe(401);
  expect((await me(req(cookie))).status).toBe(401);
}, 30000);


it("re-evaluates all six store-role combinations on the same three sessions", async () => {
  const actors = await Promise.all(["first", "second", "third"].map(registered));
  const [first, second] = actors;
  const create = async (cookie: string, name: string) => {
    const response = await stores(req(cookie, { action: "create", name: name + run }));
    expect(response.status).toBe(201);
    return (await response.json()).store_id;
  };
  const a = await create(first, "North");
  const b = await create(second, "South");
  const give = async (cookie: string, store_id: string, label: string, role: string) => {
    const response = await stores(req(cookie, { action: "grant", store_id, role, email: email(label) }));
    expect(response.status).toBe(204);
  };
  await give(first, a, "second", "Accountant");
  await give(first, a, "third", "Viewer");
  await give(second, b, "first", "Viewer");
  await give(second, b, "third", "Accountant");

  const matrix = [
    [a, ["Owner", "Accountant", "Viewer"]],
    [b, ["Viewer", "Owner", "Accountant"]],
  ] as const;
  const key = randomUUID();
  for (const [store_id, roles] of matrix) {
    const receipts = new Set<string>();
    for (const [i, cookie] of actors.entries()) {
      const expected = roles[i];
      const selected = await stores(req(cookie, { action: "select", store_id }));
      expect(selected.status).toBe(204);
      const info = await (await listStores(req(cookie))).json();
      expect(info.active_store_id).toBe(store_id);
      expect(info.stores.find((m: { id: string }) => m.id === store_id).role).toBe(expected);
      const prepare = () => upload(req(cookie, { use_demo: true, preset: "standard" },
        { "Idempotency-Key": key, "x-store-id": store_id === a ? b : a, "x-role": "Owner" }));
      const bootstrap = await initiateUpload(req(cookie, {}));
      expect(bootstrap.status).toBe(expected === "Viewer" ? 403 : 204);
      expect(bootstrap.headers.has("set-cookie")).toBe(false);
      const attempt = await prepare();
      expect(attempt.status, expected).toBe(expected === "Viewer" ? 403 : 201);
      if (expected === "Viewer") continue;
      const receipt = await attempt.json();
      expect((await (await prepare()).json()).batch_id).toBe(receipt.batch_id);
      const check = await db.query("SELECT store_id FROM settlement_batches WHERE id=$1", [receipt.batch_id]);
      expect(check.rows).toEqual([{ store_id }]);
      receipts.add(receipt.batch_id);
    }
    expect(receipts.size).toBe(2);
  }
}, 30000);

it("does not disclose mailbox challenges or accept tokens after delivery fails", async () => {
  const address = email("delivery");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 502 })));
  const result = await auth(req("", { action: "register", email: address }));
  expect(result.status).toBe(202);
  const missing = await auth(req("", { action: "forgot", email: email("unknown") }));
  expect(missing.status).toBe(202);
  expect(await result.text()).toEqual(await missing.text());
  const active = await db.query(
    "SELECT 1 FROM merchant_challenges WHERE user_id=(SELECT id FROM merchant_users WHERE email=$1)", [address]
  );
  expect(active.rowCount).toBe(0);
  expect((await auth(req("", { action: "login", email: address, password: secret(), verified: true }))).status).toBe(400);
});

it("keeps merchant authentication and demo quotas independent", async () => {
  const headers = { "x-real-ip": randomUUID() };
  const body = { action: "forgot", email: email("quota") };
  for (let count = 0; count < 30; count++) {
    expect((await auth(req("", body, headers))).status).toBe(202);
  }
  expect((await auth(req("", body, headers))).status).toBe(429);
  const demo = await initiateUpload(req("", {}, headers));
  expect(demo.status).toBe(204);
  expect(demo.headers.has("set-cookie")).toBe(true);
});

it("binds a real report to the active store and checks membership before parsing", async () => {
  const actor = await registered("report");
  const member = await registered("bookkeeper");
  const create = async (name: string) =>
    (await (await stores(req(actor, { action: "create", name: name + run }))).json()).store_id;
  const other = await create("Other");
  const shop = await create("Report");
  const grant = (role: string) => stores(req(actor, {
    action: "grant", store_id: shop, email: email("bookkeeper"), role,
  }));
  const sample = (await import("node:fs")).readFileSync("data/demo/demo-standard.csv", "utf8")
    .split(/\r?\n/).slice(0, 2).join("\n");
  function send(cookie: string, text = sample, store = shop, source = origin, extra = false, prior: string | null = "0", photos: File[] = [], order = "SHP-SG-2026-0001") {
    const body = new FormData();
    body.append("file", new File([text], "report.csv"));
    for (const photo of photos) body.append("photo", photo);
    if (photos.length) body.append("photo_order", order);
    if (prior !== null) body.append("ytd_prior_revenue_idr", prior);
    body.append("marketplace", "shopee");
    body.append("margin_percent", "20");
    if (extra) body.append("store_context", "{}");
    return upload(new Request(origin + "/api/v1/audits/upload", {
      method: "POST", body, headers: { cookie, "x-real-ip": randomUUID(), "x-store-id": store,
        ...(source ? { origin: source } : {}) },
    }));
  }
  for (const cookie of ["", actor.slice(0, -1), member]) expect((await send(cookie)).status).toBe(403);
  for (const source of ["", "https://other.example.test"]) {
    expect((await send(actor, sample, shop, source)).status).toBe(403);
  }
  expect((await send(actor, sample, other)).status).toBe(403);
  expect((await send(actor, sample, shop, origin, true)).status).toBe(400);
  expect((await send(actor, "x".repeat(2 ** 21 + 1))).status).toBe(413);
  expect((await send(actor, "x".repeat(2 ** 22))).status).toBe(413);
  for (const prior of [null, "", "-1", "12.5", "1000000000000000"]) {
    expect((await send(actor, sample, shop, origin, false, prior)).status).toBe(400);
  }
  for (const invalid of [sample.replace("shopee", "tiktok_shop"), sample.replace("1200000", "0"),
    sample.replace("order_id", "sku_code"), sample.replace("sku_code", "other")]) {
    expect((await send(actor, invalid)).status).toBe(400);
  }
  expect((await send(actor, "order_id\n123")).status).toBe(400);
  for (const bad of ["123.45", "-50", "abc", "9007199254740993"]) {
    expect((await send(actor, sample.replace(",2000000,", "," + bad + ","))).status).toBe(400);
  }
  expect((await grant("Viewer")).status).toBe(204);
  expect((await stores(req(member, { action: "select", store_id: shop }))).status).toBe(204);
  const photoBytes = await sharp({ create: { width: 32, height: 24, channels: 3, background: "red" } }).withMetadata().png().toBuffer();
  const photo = new File([new Uint8Array(photoBytes)], "private.png", { type: "image/png" });
  const attach = (cookie: string, files: File[], store = shop, order?: string) =>
    send(cookie, sample, store, origin, false, "0", files, order);
  for (const cookie of ["", member]) expect((await attach(cookie, [photo])).status).toBe(403);
  expect((await attach(actor, [photo], other)).status).toBe(403);
  expect((await attach(actor, [photo], shop, "missing")).status).toBe(400);
  expect((await attach(actor, [photo, photo])).status).toBe(400);
  for (const bad of [new File([photo], "x.jpg", { type: "image/jpeg" }),
    new File([photo.slice(0, 12)], "x.png", { type: "image/png" })]) {
    expect((await attach(actor, [bad])).status).toBe(400);
  }
  expect((await attach(actor, [new File([new Uint8Array(1048577)], "large.png")])).status).toBe(413);
  expect((await send(member, "bad")).status).toBe(403);
  const { POST: previewBank } = await import("@/app/api/v1/payout-preview/route");
  const bank = (cookie: string, store = shop, from = origin, size = 0) => {
    const body = new FormData();
    const head = "reference\tdate\tamount_idr\ttype\ttransfer\n";
    body.set("payout", new File([head+"PAY-X\t2026-01-01\t10\tRELEASED\tSINGLE"], "x.tsv"));
    body.set("bank", new File([size ? "a".repeat(size) : head+"PAY-X\t2026-01-01\t9\tCREDIT\tSINGLE"], "y.txt"));
    return previewBank(new Request(origin, { method: "POST", body,
      headers: { cookie, origin: from, "x-store-id": store, "x-real-ip": randomUUID() } }));
  };
  for (const cookie of ["", member]) expect((await bank(cookie)).status).toBe(403);
  expect((await bank(actor, other)).status).toBe(403);
  expect((await bank(actor, shop, "https://other.example.test")).status).toBe(403);
  expect((await bank(actor, shop, origin, 2**21+1)).status).toBe(413);
  expect((await bank(actor, shop, origin, 2**22)).status).toBe(413);
  const compared = await bank(actor);
  expect(compared.headers.get("cache-control")).toContain("no-store");
  expect((await compared.json()).pairs[0].delta).toBe(-1);
  const tabs = (cookie: string, store = shop, source = origin, text = sample.replaceAll(",", "\t")) => {
    const body = new FormData();
    body.set("file", new File([text], "tempel.tsv", { type: "text/tab-separated-values" }));
    body.set("paste", "1");
    body.set("marketplace", "shopee");
    body.set("margin_percent", "15");
    body.set("ytd_prior_revenue_idr", "0");
    return upload(new Request(origin + "/api/v1/audits/upload", { method: "POST", body,
      headers: { cookie, origin: source, "x-store-id": store, "x-real-ip": randomUUID() } }));
  };
  for (const cookie of ["", member]) expect((await tabs(cookie)).status).toBe(403);
  expect((await tabs(actor, other)).status).toBe(403);
  expect((await tabs(actor, shop, "https://other.example.test")).status).toBe(403);
  expect((await tabs(actor, shop, origin, sample)).status).toBe(400);
  expect((await tabs(actor, shop, origin, "x".repeat(2 ** 21 + 1))).status).toBe(413);
  const { ORDER_FIELDS, RELEASE_FIELDS } = await import("@/lib/upload/columns");
  const previewIp = randomUUID();
  const pair = (cookie: string, target = shop, from = origin, size = 0, paid = "1839999", evidence?: File) => {
    const body = new FormData();
    body.set("pair", "1");
    if (evidence) {
      body.set("photo", evidence);
      body.set("photo_order", "SHP-SG-2026-0001");
    }
    body.set("file", new File([sample], "sales.csv"));
    body.set("column_map", JSON.stringify(ORDER_FIELDS));
    body.set("release_file", new File([size ? "x".repeat(size) : sample.replace("1840000", paid).split("\n").map((line, i) =>
      line + (i ? ",RELEASED" : ",release_status")).join("\n")], "paid.csv"));
    body.set("release_column_map", JSON.stringify(RELEASE_FIELDS));
    body.set("marketplace", "shopee");
    body.set("ytd_prior_revenue_idr", "0");
    body.set("margin_percent", "15");
    return upload(new Request(origin + "/api/v1/audits/upload", { method: "POST", body,
      headers: { cookie, origin: from, "x-store-id": target, "x-real-ip": previewIp } }));
  };
  for (const cookie of ["", member]) expect((await pair(cookie)).status).toBe(403);
  expect((await pair(actor, other)).status).toBe(403);
  expect((await pair(actor, shop, "https://other.example.test")).status).toBe(403);
  expect((await pair(actor, shop, origin, 2 ** 21 + 1)).status).toBe(413);
  expect((await pair(actor, shop, origin, 2 ** 22)).status).toBe(413);
  const invalidPhoto = new File(["invalid"], "fake.png", {type: "image/png"});
  expect((await pair(actor, shop, origin, 0, "1839999", invalidPhoto)).status).toBe(400);
  const preview = await pair(actor, shop, origin, 0, "1839999", photo);
  expect(preview.status).toBe(200);
  const { hashClientIp } = await import("@/lib/rate-limit");
  const usage = await db.query("SELECT request_count FROM rate_limits WHERE ip_hash=$1", [hashClientIp(previewIp)]);
  expect(Number(usage.rows[0]?.request_count)).toBe(1);
  expect(preview.headers.get("cache-control")).toContain("no-store");
  const payload = await preview.json();
  expect(Object.keys(payload)).toEqual(["reconciliation"]);
  expect(payload.reconciliation.differences[0]).toMatchObject({ expected: 1840000, payout: 1839999, payoutDelta: -1 });
  const { GET: sampleReport } = await import("@/app/api/v1/reports/sample/route");
  const bytes = await sampleReport(new Request(origin + "/?format=xlsx&seed=1")).arrayBuffer();
  const excel = (cookie: string, sheets: string[], target = shop, from = origin) => {
    const body = new FormData();
    body.set("file", new File([bytes], "report.xlsx"));
    body.set("column_map", JSON.stringify(sample.split("\n")[0].split(",")));
    body.set("marketplace", "shopee");
    body.set("ytd_prior_revenue_idr", "0");
    body.set("margin_percent", "15");
    for (const sheet of sheets) body.append("sheet_name", sheet);
    return upload(new Request(origin + "/api/v1/audits/upload", {
      method: "POST", body, headers: { cookie, origin: from, "x-store-id": target, "x-real-ip": randomUUID() },
    }));
  };
  for (const sheets of [[], ["Summary"], ["Missing"], ["Detail", "Summary"]]) {
    expect((await excel(actor, sheets)).status).toBe(400);
  }
  for (const cookie of ["", member]) expect((await excel(cookie, ["Detail"])).status).toBe(403);
  expect((await excel(actor, ["Detail"], other)).status).toBe(403);
  expect((await excel(actor, ["Detail"], shop, "https://other.example.test")).status).toBe(403);
  expect((await db.query("SELECT id FROM settlement_batches WHERE store_id=$1", [shop])).rowCount).toBe(0);
  expect((await tabs(actor)).status).toBe(201);
  expect((await pair(actor, shop, origin, 0, "1840000")).status).toBe(201);
  expect((await excel(actor, ["Detail"])).status).toBe(201);
  expect((await send(actor)).status).toBe(201);
  expect((await grant("Accountant")).status).toBe(204);
  const response = await attach(member, [photo]);
  expect((await bank(member)).status).toBe(200);
  expect(response.status).toBe(201);
  const { thread_id } = await response.json();
  const ctx = { params: Promise.resolve({ threadId: thread_id }) };
  expect(await (await stream(req(member), ctx)).text()).toContain("WAITING_HITL");
  const result = await (await state(req(actor), ctx)).json();
  const { ingest } = (await db.query("SELECT store_context->'_ingest' AS ingest FROM settlement_batches WHERE thread_id=$1", [thread_id])).rows[0];
  expect(ingest.evidence_images).toEqual([]);
  expect(JSON.stringify(ingest)).not.toContain("private.png");
  expect(JSON.stringify(result)).not.toContain("data:image");
  const meta = await sharp(Buffer.from(ingest.manual_photo.url.split(",")[1], "base64")).metadata();
  expect(meta.format).toBe("jpeg");
  expect(meta.exif).toBeUndefined();
  expect(result.batch).toMatchObject({ total_orders: 1, gross_revenue_idr: 2000000, status: "WAITING_HITL" });
  expect(result.store_context).toMatchObject({ ytd_prior_revenue_idr: 0, target_margin_bps: 2000 });
  expect(result.transactions[0].order_id).toBe("SHP-SG-2026-0001");
  const decide = (i: number, profile?: ReturnType<typeof simulationProfile>) => {
    const { id, proposal_version, proposal_hash } = result.hitl_approvals[i];
    const edited_payload = profile && { store_profile: profile };
    return resolve(req(actor, {
      proposal_version, proposal_hash, decision: profile ? "EDITED" : "APPROVED",
      edited_payload, revision_hash: edited_payload && digest(revisionContent(proposal_hash, proposal_version, edited_payload)),
    }, { "Idempotency-Key": randomUUID() }), { params: Promise.resolve({ approvalId: id }) });
  };
  expect((await decide(0)).status).toBe(200);
  const fixture = simulationProfile("Report" + run);
  expect((await decide(1)).status).toBe(400);
  expect((await decide(1, { ...fixture, fictional_npwp: "UNAPPROVED" })).status).toBe(400);
  expect((await decide(1, { ...fixture, store_name: "Other" + run })).status).toBe(400);
  expect((await decide(1, fixture)).status).toBe(200);
  expect((await stores(req(actor, { action: "select", store_id: other }))).status).toBe(204);
  expect((await state(req(actor), ctx)).status).toBe(404);
});

it("disables missing or invalid provider settings without issuing a challenge", async () => {
  const { providers } = await import("@/lib/merchant/providers");
  const { POST: begin } = await import("@/app/api/v1/auth/google/route");
  vi.stubEnv("MERCHANT_GOOGLE_ID", "local-client");
  vi.stubEnv("MERCHANT_GOOGLE_SECRET", " ");
  expect((await begin(req("", {}))).status).toBe(503);
  for (const value of ["", "invalid", "http://mail.example.test", "https://user@mail.example.test"]) {
    vi.stubEnv("MERCHANT_MAIL_URL", value);
    expect(providers()).toEqual({ google: false, email: false });
    expect((await auth(req("", { action: "register", email: email("blocked") }))).status).toBe(503);
  }
  expect(mail.has(email("blocked"))).toBe(false);
  vi.stubEnv("MERCHANT_ORIGIN", "invalid");
  expect((await me(req())).status).toBe(503);
});
