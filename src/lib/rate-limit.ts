import crypto from "node:crypto";
import { getPool } from "@/lib/db/pool";

export const RATE_LIMIT_MAX_PER_HOUR = 15;

export function hashClientIp(ip: string): string {
  const envSalt = process.env.RATE_LIMIT_SALT?.trim();
  if (!envSalt && process.env.NODE_ENV === "production") {
    throw new Error(
      "RATE_LIMIT_SALT environment variable must be configured in production."
    );
  }
  const salt = envSalt || "settleguard-default-dev-salt";
  return crypto
    .createHash("sha256")
    .update(`${salt}:${ip.trim() || "unknown"}`)
    .digest("hex");
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}

export function getHourlyWindowStart(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
      0,
      0,
      0
    )
  );
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  request_count: number;
  window_start: string;
}

export async function checkAndConsumeRateLimit(
  request: Request,
  limit: number = RATE_LIMIT_MAX_PER_HOUR,
  bucket: "demo" | "merchant" = "demo"
): Promise<RateLimitResult> {
  const ip = extractClientIp(request);
  const ipHash = hashClientIp(bucket === "demo" ? ip : "merchant:" + ip);
  const windowStart = getHourlyWindowStart();
  const pool = getPool();

  const { rows } = await pool.query<{ request_count: number }>(
    `INSERT INTO rate_limits (ip_hash, window_start, request_count)
     VALUES ($1, $2, 1)
     ON CONFLICT (ip_hash, window_start)
     DO UPDATE SET request_count = rate_limits.request_count + 1
     RETURNING request_count`,
    [ipHash, windowStart.toISOString()]
  );

  const count = Number(rows[0]?.request_count ?? 1);
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    limit,
    request_count: count,
    window_start: windowStart.toISOString(),
  };
}
