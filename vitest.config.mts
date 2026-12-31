import path from "node:path";
import { defineConfig } from "vitest/config";

// Validate before collecting suites, including those that load dotenv on import.
// Never let a missing shell variable fall through to an application's .env.local.
const db = URL.parse(process.env.DATABASE_URL ?? "");
if (!db || !["postgres:", "postgresql:"].includes(db.protocol) ||
    !["127.0.0.1", "localhost"].includes(db.hostname) ||
    !/^\/\w+_test$/.test(db.pathname) || db.search || db.hash) {
  throw new Error("Vitest requires an explicit loopback PostgreSQL database ending in _test.");
}
process.env.GEMINI_API_KEY = "";
process.env.BITESHIP_API_KEY = "";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globals: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
