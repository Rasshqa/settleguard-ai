import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db/pool";
import { merchantCookie, merchantCookieOptions, merchantIdentity, sessionHash } from "@/lib/session";
import { AccessError, emailSchema, endpoint, origin, readJson, throttle } from "@/lib/merchant/http";
import { providers } from "@/lib/merchant/providers";
import { challenge, login, setPassword } from "@/lib/merchant/identity";

const password = z.string().min(15).max(128);
const token = z.string().regex(/^[0-9a-f]{64}$/);
const commands = z.discriminatedUnion("action", [
  z.object({ action: z.literal("register"), email: emailSchema }).strict(),
  z.object({ action: z.literal("verify"), token, password }).strict(),
  z.object({ action: z.literal("login"), email: emailSchema, password }).strict(),
  z.object({ action: z.literal("forgot"), email: emailSchema }).strict(),
  z.object({ action: z.literal("reset"), token, password }).strict(),
  z.object({ action: z.literal("logout") }).strict(),
  z.object({ action: z.literal("logout_all") }).strict(),
]);

export async function GET(request: Request) {
  return endpoint(async () => {
    origin();
    const account = await merchantIdentity(sessionHash(request));
    if (!account) throw new AccessError(401);
    return NextResponse.json(account);
  });
}

export async function POST(request: Request) {
  return endpoint(async () => {
    const data = await readJson(request, commands);
    if (data.action === "logout" || data.action === "logout_all") {
      const hash = sessionHash(request);
      if (data.action === "logout_all") {
        const account = await merchantIdentity(hash);
        if (!account) throw new AccessError(401);
        await getPool().query("DELETE FROM merchant_sessions WHERE user_id=$1", [account.id]);
      } else {
        await getPool().query("DELETE FROM merchant_sessions WHERE token_hash=$1", [hash]);
      }
      const response = new NextResponse(null, { status: 204 });
      response.cookies.set(merchantCookie, "", { ...merchantCookieOptions, maxAge: 0 });
      return response;
    }
    if (!providers().email) throw new AccessError(503);
    await throttle(request);
    switch (data.action) {
      case "register": return challenge(data.email, "verify");
      case "forgot": return challenge(data.email, "reset");
      case "verify":
      case "reset": return setPassword(data.token, data.action, data.password);
      case "login": return login(data.email, data.password);
    }
  });
}
