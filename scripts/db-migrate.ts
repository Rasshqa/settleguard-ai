import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { closePool, getPool } from "../src/lib/db/pool";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config();

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing. Set it in .env.local or env.");
  }

  const schemaPath = path.resolve(process.cwd(), "db/schema.sql");
  const sql = fs.readFileSync(schemaPath, "utf8");

  const pool = getPool();
  console.log("[db:migrate] Applying db/schema.sql...");
  await pool.query(sql);
  console.log("[db:migrate] Domain tables, indexes, and seed applied.");

  console.log("[db:migrate] Running PostgresSaver.setup()...");
  const checkpointer = new PostgresSaver(pool);
  await checkpointer.setup();
  console.log("[db:migrate] LangGraph checkpoint tables ready.");

  await closePool();
}

main().catch(async (error) => {
  console.error("[db:migrate] Failed:", error);
  await closePool();
  process.exit(1);
});
