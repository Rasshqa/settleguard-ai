import { readFileSync } from "node:fs";
import { closePool, getPool } from "../src/lib/db/pool";

async function main() {
  // Require an explicit release target. Never fall back to a developer's .env.local.
  const target = process.env.DATABASE_URL?.trim();
  if (!target) {
    console.error("[db:preflight] Set DATABASE_URL explicitly. Release blocked.");
    process.exitCode = 1;
    return;
  }
  const url = URL.parse(target);
  if (!url?.hostname || !["postgres:", "postgresql:"].includes(url.protocol) || url.pathname.length <= 1) {
    console.error("[db:preflight] Invalid DATABASE_URL. Release blocked.");
    process.exitCode = 1;
    return;
  }

  const sql = readFileSync("db/preflight.sql", "utf8");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const { rows } = await client.query<{ problem: string }>(sql);
    await client.query("ROLLBACK");
    if (rows.length) {
      console.error("[db:preflight] Schema drift. Release blocked. Missing or incompatible:");
      for (const { problem } of rows) console.error("- " + problem);
      process.exitCode = 1;
      return;
    }
    console.log("[db:preflight] OK");
  } finally {
    client.release(true);
  }
}

main().finally(closePool).catch(() => {
  // Driver and URL parsing errors can contain credentials or infrastructure details.
  console.error("[db:preflight] Cannot inspect database. Check connection and catalog access. Release blocked.");
  process.exitCode = 1;
});
