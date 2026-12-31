const db = new URL(process.env.DATABASE_URL || "postgresql://invalid/");
if (!["localhost", "127.0.0.1"].includes(db.hostname) || !/^\/\w+_test$/.test(db.pathname) || db.search) {
  throw new Error("Set DATABASE_URL to a local, disposable database ending in _test.");
}
process.env.GEMINI_API_KEY = "";
process.env.BITESHIP_API_KEY = "";
