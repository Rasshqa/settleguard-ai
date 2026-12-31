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
