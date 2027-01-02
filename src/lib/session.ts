import { activeJury, budget, juryOrigin } from "@/lib/demo/jury-session";
import type { PoolClient } from "pg";
import { createHash, randomBytes } from "node:crypto";
import { getPool } from "@/lib/db/pool";
import { NextRequest } from "next/server";

export const sessionCookie = process.env.NODE_ENV === "production" ? "__Host-sg" : "sg";

export function ownerHash(token?: string) {
  return token && /^[0-9a-f]{64}$/.test(token)
    ? createHash("sha256").update(token).digest("hex")
    : null;
}

export function requestOwner(request: Request) {
  return ownerHash(new NextRequest(request.url, { headers: request.headers }).cookies.get(sessionCookie)?.value);
}

export async function uploadSession(request: Request) {
  const existing = requestOwner(request);
  // Only reuse a server-issued session, including a pending first upload.
  if (existing) {
    const issued = await getPool().query(
      `SELECT 1 FROM settlement_batches WHERE owner_hash = $1
       UNION ALL
       SELECT 1 FROM upload_sessions WHERE owner_hash = $1 AND expires_at > now()
       LIMIT 1`, [existing]
    );
    if (issued.rowCount) return { owner: existing };
  }
  const token = randomBytes(32).toString("hex");
  return { owner: ownerHash(token), token };
}

export const merchantCookie = process.env.NODE_ENV === "production" ? "__Host-sg-merchant" : "sg-merchant";
export const merchantCookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "strict", path: "/", maxAge: 8 * 3600,
} as const;

export type StoreRole = "Owner" | "Accountant" | "Viewer";
export type Permission = "read" | "prepare" | "approve";
type CookieJar = { get(name: string): { value: string } | undefined };

export function browserCookies(request: Request) {
  return new NextRequest(request.url, { headers: request.headers }).cookies;
}

export function sessionHash(request: Request) {
  return ownerHash(browserCookies(request).get(merchantCookie)?.value);
}

export async function merchantIdentity(hash: string | null) {
  if (!hash || !process.env.MERCHANT_ORIGIN) return null;
  const result = await getPool().query<{ id: string; email: string; store_id: string | null }>(
    `SELECT u.id, u.email, s.store_id FROM merchant_sessions s
     JOIN merchant_users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at>now() AND u.verified_at IS NOT NULL`, [hash]
  );
  return result.rows[0] ?? null;
}

export interface StoreActor {
  user_id: string;
  store_id: string;
  role: StoreRole;
  name: string;
}

// A mutation holds both authorization rows until commit. Role, store changes
// and session invalidation take effect on the next operation, including replay.
export async function storeActor(hash: string | null, permission: Permission, client?: PoolClient) {
  if (!hash || !process.env.MERCHANT_ORIGIN) return null;
  const { rows } = await (client ?? getPool()).query<StoreActor>(
    `SELECT s.user_id, m.store_id, m.role, st.name
     FROM merchant_sessions s
     JOIN merchant_users u ON u.id=s.user_id AND u.verified_at IS NOT NULL
     JOIN store_memberships m ON m.store_id=s.store_id AND m.user_id=s.user_id
     JOIN merchant_stores st ON st.id=m.store_id
     WHERE s.token_hash=$1 AND s.expires_at>now()
     ${client ? "FOR SHARE OF s,m" : ""}`, [hash]
  );
  const actor = rows[0];
  if (!actor) return null;
  if (permission === "approve" && actor.role !== "Owner") return null;
  if (permission === "prepare" && !["Owner", "Accountant"].includes(actor.role)) return null;
  return actor;
}

export function storeScope(id: string) {
  return "store:" + id;
}

export async function workspaceAccess(jar: CookieJar, permission: Permission = "read") {
  const merchant = jar.get(merchantCookie);
  if (!merchant) {
    const token = jar.get(sessionCookie)?.value;
    if (!token?.startsWith("jury.")) return {scope: ownerHash(token), role:null};
    const owner = await activeJury(token);
    return {scope: owner && await budget("read", owner) ? owner : null, role:null};
  }
  const actor = await storeActor(ownerHash(merchant.value), permission);
  return { scope: actor ? storeScope(actor.store_id) : null, role: actor?.role ?? null };
}

export async function cookieScope(jar: CookieJar, permission: Permission = "read") {
  return (await workspaceAccess(jar, permission)).scope;
}

export async function requestScope(request: Request, permission: Permission = "read") {
  if (request.headers.get("sec-fetch-site") === "cross-site") return null;
  const jar = browserCookies(request);
  // EventSource may omit Origin on same-origin GET. Never start the graph via navigation.
  if (permission === "prepare" && !jar.has(merchantCookie) && jar.get(sessionCookie)?.value.startsWith("jury.")) {
    if (request.headers.has("origin") ? !juryOrigin(request) : request.headers.get("sec-fetch-site") !== "same-origin") return null;
  }
  return cookieScope(jar, permission);
}
