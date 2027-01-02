import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { checkAndConsumeRateLimit } from "@/lib/rate-limit";
import { uploadSession, sessionCookie, browserCookies, merchantCookie, sessionHash, storeActor } from "@/lib/session";

// Establish the actor before sending the first upload with an Idempotency-Key.
export async function POST(request: Request) {
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  if (browserCookies(request).has(merchantCookie)) {
    if (!process.env.MERCHANT_ORIGIN || request.headers.get("origin") !== process.env.MERCHANT_ORIGIN ||
        !await storeActor(sessionHash(request), "prepare")) {
      return NextResponse.json({ error: "Akses toko ditolak." }, { status: 403 });
    }
    return response;
  }
  const session = await uploadSession(request);
  if (!session.token) return response;

  const rate = await checkAndConsumeRateLimit(request);
  if (!rate.allowed) return NextResponse.json({ error: "Batas sesi demo tercapai." }, { status: 429 });

  await getPool().query(
    `WITH expired AS (DELETE FROM upload_sessions WHERE expires_at <= now())
     INSERT INTO upload_sessions (owner_hash) VALUES ($1)`,
    [session.owner]
  );
  response.cookies.set(sessionCookie, session.token, {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/",
  });
  return response;
}
