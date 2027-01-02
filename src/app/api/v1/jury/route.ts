import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { browserCookies, merchantCookie, sessionCookie } from "@/lib/session";
import { getPool } from "@/lib/db/pool";
import { issue } from "@/lib/demo/jury";
import { juryOrigin, activeJury, budget, juryOwner } from "@/lib/demo/jury-session";

export async function POST(request: Request) {
  const jar = browserCookies(request);
  if (!juryOrigin(request) || jar.has(merchantCookie)) return new Response(null, { status: 403 });
  const params = new URL(request.url).searchParams;
  const format = params.get("format") ?? "", scenario = params.get("scenario") ?? "";
  if (!["csv","tsv","xlsx"].includes(format) || !["normal","return","gap"].includes(scenario))
    return new Response(null, { status: 400 });
  const existing = await activeJury(jar.get(sessionCookie)?.value);
  const token = "jury." + randomBytes(32).toString("hex");
  const owner = existing ?? juryOwner(token);
  if (!await budget("package", owner)) return new Response(null, { status: 429 });
  if (!existing) await getPool().query(
    `WITH expired AS (DELETE FROM upload_sessions WHERE expires_at<=now() AND
       (owner_hash LIKE 'jury:%' OR owner_hash LIKE 'receipt:jury:%'))
     INSERT INTO upload_sessions(owner_hash,expires_at) VALUES($1,now()+interval '15 minutes')`, [owner]);
  const response = NextResponse.json(await issue(owner, format, scenario), { headers: { "Cache-Control": "no-store" } });
  if (!existing) response.cookies.set(sessionCookie, token, {
    path: "/", httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 900,
  });
  return response;
}
