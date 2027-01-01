import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { merchantCookie, merchantCookieOptions, ownerHash } from "@/lib/session";
import { providers } from "./providers";
import { AccessError, transaction } from "./http";

type Purpose = "verify" | "reset";
export const randomToken = () => randomBytes(32).toString("hex");

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, result) => error ? reject(error) : resolve(result));
  });
}

// The configured mail adapter is the sole recipient of the raw challenge.
export async function challenge(email: string, purpose: Purpose) {
  const url = process.env.MERCHANT_MAIL_URL;
  const key = process.env.MERCHANT_MAIL_KEY;
  if (!url || !key || !providers().email) throw new AccessError(503);
  const token = randomToken();
  const hash = ownerHash(token);
  const issued = await getPool().query(
    `WITH candidate AS (
       INSERT INTO merchant_users (email)
       SELECT $1 WHERE $2='verify' OR EXISTS (
         SELECT 1 FROM merchant_users WHERE email=$1 AND password_hash IS NOT NULL AND verified_at IS NOT NULL
       )
       ON CONFLICT (email) DO UPDATE SET email=EXCLUDED.email
       WHERE ($2='verify' AND merchant_users.verified_at IS NULL)
          OR ($2='reset' AND merchant_users.password_hash IS NOT NULL)
       RETURNING id
     )
     INSERT INTO merchant_challenges(user_id,purpose,token_hash,expires_at)
     SELECT id,$2,$3, now()+interval '15 minutes' FROM candidate
     ON CONFLICT (user_id,purpose) DO UPDATE SET token_hash=$3,expires_at=EXCLUDED.expires_at`,
    [email, purpose, hash]
  );
  if (issued.rowCount) {
    try {
      const result = await fetch(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
        headers: { authorization: "Bearer " + key, "content-type": "application/json" },
        body: JSON.stringify({ email, purpose, token, expires_in_seconds: 900 }),
      });
      if (!result.ok) throw new Error("Mail delivery failed");
    } catch {
      await getPool().query("DELETE FROM merchant_challenges WHERE token_hash=$1", [hash]);
    }
  }
  return NextResponse.json({ message: "Periksa email Anda jika permintaan memenuhi syarat." }, { status: 202 });
}

export async function setPassword(token: string, purpose: Purpose, password: string) {
  const salt = randomToken();
  const encoded = salt + ":" + (await derive(password, salt)).toString("hex");
  await transaction(async db => {
    // Lock the user first so login and reset cannot race to issue a stale session.
    const { rows } = await db.query(
      `SELECT u.id FROM merchant_users u JOIN merchant_challenges c ON u.id=c.user_id
       WHERE c.token_hash=$1 AND c.purpose=$2 AND c.expires_at>now() FOR UPDATE OF u`,
      [ownerHash(token), purpose]
    );
    if (!rows.length) throw new AccessError(400);
    const user = rows[0].id;
    const consumed = await db.query(
      "DELETE FROM merchant_challenges WHERE user_id=$1 AND token_hash=$2 AND purpose=$3 AND expires_at>now()",
      [user, ownerHash(token), purpose]
    );
    if (!consumed.rowCount) throw new AccessError(400);
    await db.query("UPDATE merchant_users SET password_hash=$2,verified_at=coalesce(verified_at,now()) WHERE id=$1", [user, encoded]);
    await db.query("DELETE FROM merchant_sessions WHERE user_id=$1", [user]);
  });
  return new NextResponse(null, { status: 204 });
}

export async function login(email: string, password: string) {
  const { rows } = await getPool().query(
    "SELECT id,password_hash FROM merchant_users WHERE email=$1 AND verified_at IS NOT NULL", [email]
  );
  const encoded: string | undefined = rows[0]?.password_hash;
  const [salt, hash] = encoded?.split(":") ?? [randomToken(), "00".repeat(64)];
  const match = timingSafeEqual(await derive(password, salt), Buffer.from(hash, "hex"));
  if (!match || !encoded) throw new AccessError(401);
  return issueSession(rows[0].id, encoded);
}

export async function issueSession(id: string, expectedPassword: string | null) {
  const token = randomToken();
  const response = await transaction(async db => {
    const account = await db.query(
      `SELECT id FROM merchant_users WHERE id=$1 AND verified_at IS NOT NULL
        AND password_hash IS NOT DISTINCT FROM $2 FOR SHARE`, [id, expectedPassword]
    );
    if (!account.rowCount) throw new AccessError(401);
    await db.query(
      `WITH expired AS (DELETE FROM merchant_sessions WHERE expires_at <= now())
       INSERT INTO merchant_sessions (user_id, token_hash, expires_at)
       VALUES ($1,$2,now()+interval '8 hours')`, [id, ownerHash(token)]
    );
    return NextResponse.json({ user_id: id });
  });
  response.cookies.set(merchantCookie, token, merchantCookieOptions);
  return response;
}
