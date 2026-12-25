import { Pool } from "pg";

declare global {
  var __settleGuardPgPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }

  const isLocalHost =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");

  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocalHost ? false : { rejectUnauthorized: false },
  });
}

export function getPool(): Pool {
  if (!globalThis.__settleGuardPgPool) {
    globalThis.__settleGuardPgPool = createPool();
  }
  return globalThis.__settleGuardPgPool;
}

export async function closePool(): Promise<void> {
  if (globalThis.__settleGuardPgPool) {
    await globalThis.__settleGuardPgPool.end();
    globalThis.__settleGuardPgPool = undefined;
  }
}
