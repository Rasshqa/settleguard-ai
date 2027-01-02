import { createHash } from "node:crypto";
import { getPool } from "@/lib/db/pool";
import { origin } from "@/lib/merchant/http";
import { getHourlyWindowStart } from "@/lib/rate-limit";

export function juryOrigin(request: Request) {
  try {
    const site = request.headers.get("sec-fetch-site");
    return (!site || site === "same-origin") && request.headers.get("origin") === origin();
  } catch { return false; }
}

export function juryOwner(token: string) {
  return "jury:" + createHash("sha256").update(token).digest("hex");
}

export async function activeJury(token?: string) {
  if (!token || !/^jury\.[a-f0-9]{64}$/.test(token)) return null;
  const owner = juryOwner(token);
  const result = await getPool().query(
    "SELECT 1 FROM upload_sessions WHERE owner_hash=$1 AND expires_at>now()", [owner]);
  return result.rowCount ? owner : null;
}

// Shared by all instances. Never key global protection on forwarded IP headers.
export async function budget(action: "package" | "upload" | "review" | "read", owner?: string) {
  const limit = { package: 6, upload: 10, review: 24, read: 120 }[action];
  for (const key of ["global", ...(owner ? [owner] : [])]) {
    const hash = createHash("sha256").update("jury:" + action + ":" + key).digest("hex");
    const result = await getPool().query(
      `INSERT INTO rate_limits(ip_hash,window_start,request_count) VALUES($1,$2,1)
       ON CONFLICT(ip_hash,window_start) DO UPDATE SET request_count=rate_limits.request_count+1
       WHERE rate_limits.request_count < $3 RETURNING request_count`,
      [hash, getHourlyWindowStart(), key === "global" ? limit * 30 : limit]);
    if (!result.rowCount) return false;
  }
  return true;
}
