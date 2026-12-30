import { createHash, randomBytes } from "node:crypto";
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

export function uploadSession(request: Request) {
  const existing = requestOwner(request);
  if (existing) return { owner: existing };
  const token = randomBytes(32).toString("hex");
  return { owner: ownerHash(token), token };
}
