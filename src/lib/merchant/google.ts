import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { browserCookies, merchantCookie } from "@/lib/session";
import { AccessError, emailSchema, origin, throttle } from "./http";
import { issueSession, randomToken } from "./identity";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const challengeCookie = merchantCookie + "-google";
const cookieOptions = { secure: process.env.NODE_ENV === "production", httpOnly: true,
  path: "/", sameSite: "lax", maxAge: 300 } as const;
function hash(text: string) {
  return createHash("sha256").update(text).digest("base64url");
}
function config() {
  const id = process.env.MERCHANT_GOOGLE_ID;
  const secret = process.env.MERCHANT_GOOGLE_SECRET;
  if (!id?.trim() || !secret?.trim()) throw new AccessError(503);
  return { id, secret, redirect: origin() + "/api/v1/auth/google/callback" };
}

export async function beginGoogle(request: Request) {
  const { id, redirect } = config();
  if (request.headers.get("origin") !== origin()) throw new AccessError(403);
  await throttle(request);
  const verifier = randomToken();
  const params = new URLSearchParams({
    client_id: id, redirect_uri: redirect, response_type: "code", scope: "openid email",
    state: hash("state:" + verifier), nonce: hash("nonce:" + verifier),
    code_challenge_method: "S256", code_challenge: hash(verifier),
  });
  const response = NextResponse.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + params });
  response.cookies.set(challengeCookie, verifier, cookieOptions);
  return response;
}

export async function finishGoogle(request: Request) {
  const { id, secret, redirect } = config();
  const params = new URL(request.url).searchParams;
  const verifier = browserCookies(request).get(challengeCookie)?.value;
  const code = params.get("code");
  if (!verifier || !/^[a-f0-9]{64}$/.test(verifier) || !code || code.length > 2048 ||
      params.get("state") !== hash("state:" + verifier)) throw new AccessError(400);

  let claims;
  try {
    const result = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({ client_id: id, client_secret: secret, code,
        grant_type: "authorization_code", redirect_uri: redirect, code_verifier: verifier }),
    });
    if (!result.ok) throw new AccessError(401);
    const { id_token } = await result.json();
    const verified = await jwtVerify(id_token, keys, {
      issuer: ["accounts.google.com", "https://accounts.google.com"], audience: id,
      algorithms: ["RS256"], requiredClaims: ["exp", "iat", "sub", "nonce"],
      maxTokenAge: "5m",
    });
    claims = verified.payload;
  } catch {
    throw new AccessError(401);
  }
  const email = emailSchema.safeParse(claims.email);
  if (typeof claims.sub !== "string" || claims.sub.length > 255 || claims.nonce !== hash("nonce:" + verifier) || claims.email_verified !== true ||
      !claims.sub || !email.success || (claims.azp && claims.azp !== id) ||
      !(email.data.endsWith("@gmail.com") || (typeof claims.hd === "string" && claims.hd.length))) {
    throw new AccessError(401);
  }

  // Never link an existing password identity on the strength of an email match.
  const result = await getPool().query(
    `INSERT INTO merchant_users (email,google_sub,verified_at) VALUES ($1,$2,now())
     ON CONFLICT DO NOTHING RETURNING id`, [email.data, claims.sub]
  );
  const user = result.rows[0] ?? (await getPool().query(
    "SELECT id FROM merchant_users WHERE google_sub=$1 AND email=$2 AND verified_at IS NOT NULL",
    [claims.sub, email.data]
  )).rows[0];
  if (!user) throw new AccessError(409);
  const response = await issueSession(user.id, null);
  response.cookies.set(challengeCookie, "", { ...cookieOptions, maxAge: 0 });
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
