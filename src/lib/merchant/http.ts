import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { z } from "zod";
import { getPool } from "@/lib/db/pool";
import { boundedBody } from "@/lib/upload/body";
import { checkAndConsumeRateLimit } from "@/lib/rate-limit";

export class AccessError extends Error {
  constructor(public status: number) { super("Merchant request failed"); }
}

export function origin() {
  const base = process.env.MERCHANT_ORIGIN;
  if (!base) throw new AccessError(503);
  const url = URL.parse(base);
  if (!url || url.origin !== base || (url.protocol !== "https:" &&
    (url.protocol !== "http:" || process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1"].includes(url.hostname)))) {
    throw new AccessError(503);
  }
  return base;
}

export async function endpoint(run: () => Promise<Response>) {
  try {
    const result = await run();
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  } catch (error) {
    const status = error instanceof AccessError ? error.status : 500;
    return NextResponse.json({ error: "Permintaan akun atau toko tidak dapat diproses." },
      { status, headers: { "Cache-Control": "private, no-store" } });
  }
}

export const emailSchema = z.string().trim().email().max(254).toLowerCase();

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (request.headers.get("origin") !== origin()) throw new AccessError(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new AccessError(415);
  const body = await boundedBody(request, 4096);
  if (!body) throw new AccessError(413);
  const parsed = schema.safeParse(await body.json().catch(() => null));
  if (!parsed.success) throw new AccessError(400);
  return parsed.data;
}

export async function throttle(request: Request) {
  if (!(await checkAndConsumeRateLimit(request, 30, "merchant")).allowed) throw new AccessError(429);
}

export async function transaction<T>(run: (client: PoolClient) => Promise<T>) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
