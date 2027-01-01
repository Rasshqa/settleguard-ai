// Run with node --import tsx on a disposable local database. See README.md.
require("../test-db.ts");
const { chromium } = require("playwright");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const XLSX = require("xlsx");
const { getPool, closePool } = require("../../src/lib/db/pool.ts");
const { challenge, setPassword } = require("../../src/lib/merchant/identity.ts");

async function run() {
  const base = process.env.MERCHANT_ORIGIN;
  assert.match(base, /^https?:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const run = randomUUID();
  const email = run + "@example.test";
  const password = randomUUID();
  process.env.MERCHANT_MAIL_URL = "https://mail.example.test/send";
  process.env.MERCHANT_MAIL_KEY = randomUUID();
  const original = global.fetch;
  let token;
  global.fetch = async (url, init) => {
    assert.equal(url, process.env.MERCHANT_MAIL_URL);
    token = JSON.parse(init.body).token;
    return new Response(null, { status: 202 });
  };
  const db = getPool();
  let browser;
  try {
    await challenge(email, "verify");
    global.fetch = original;
    await setPassword(token, "verify", password);
    for (const role of ["Owner", "Accountant", "Viewer"]) {
      await db.query(`WITH shop AS (INSERT INTO merchant_stores(name) VALUES ($1) RETURNING id)
        INSERT INTO store_memberships(store_id,user_id,role)
        SELECT shop.id,u.id,$2 FROM shop,merchant_users u WHERE u.email=$3`, [role + run, role, email]);
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(20000);
    await page.goto(base + "/workspace");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Kata sandi").fill(password);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    const picker = page.getByRole("combobox", { name: "Pilih toko" });
    const choose = role => picker.selectOption({ label: role + run + " · " + role });
    await choose("Viewer");
    assert.equal(await page.getByRole("button", { name: "Cek laporan standar" }).count(), 0);
    await page.getByText(/Viewer hanya/).waitFor();
    assert.equal(await page.locator('input[type=file]').count(), 0);
    const cookie = (await page.context().cookies()).find(item => item.name.endsWith("sg-merchant"));
    assert(cookie.httpOnly && cookie.sameSite === "Strict");
    if (base.startsWith("https:")) assert(cookie.secure && cookie.name.startsWith("__Host-"));
    const [header, row] = require("node:fs").readFileSync("data/demo/demo-standard.csv", "utf8").split(/\r?\n/);
    for (const [role, ext] of [["Owner", "csv"], ["Accountant", "xlsx"]]) {
      await Promise.all([page.waitForResponse(res => res.url().endsWith("/stores") && res.status() === 204), choose(role)]);
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([header.split(","), row.split(",")]), "Laporan");
      const buffer = ext === "csv" ? Buffer.from(header + "\n" + row)
        : XLSX.write(book, { type: "buffer", bookType: "xlsx" });
      await page.getByLabel("File laporan").setInputFiles({ name: "report." + ext, buffer, mimeType: "application/octet-stream" });
      if (process.env.QA_OUT) await page.screenshot({ path: process.env.QA_OUT + "/merchant-" + ext + ".png" });
      const uploaded = page.waitForResponse(res => res.url().endsWith("/audits/upload"));
      await page.getByRole("button", { name: "Unggah dan periksa" }).click();
      const res = await uploaded;
      assert.match(res.request().headers()["content-type"], /^multipart\/form-data/);
      assert.equal(res.status(), 201);
      await page.waitForURL(base + "/workspace/*");
      const thread_id = new URL(page.url()).pathname.split("/").at(-1);
      await page.getByRole("button", { name: "Tinjau Langkah Berikutnya" }).waitFor();
      const state = await (await page.request.get(base + "/api/v1/audits/" + thread_id + "/state")).json();
      assert.equal(state.batch.status, "WAITING_HITL");
      assert.equal(state.batch.store_name, role + run);
      assert.equal(state.deterministic_summary.gross_revenue_idr, 2000000);
      assert.equal(state.transactions.length, 1);
      console.log(role, ext, state.batch.status);
      await page.goto(base + "/workspace");
    }
    await page.getByRole("button", { name: "Keluar" }).click();
    await page.getByLabel("Kata sandi").waitFor();
    assert.equal((await page.request.get(base + "/api/v1/stores")).status(), 401);
  } finally {
    global.fetch = original;
    await browser?.close();
    await db.query("DELETE FROM settlement_batches WHERE store_id IN (SELECT id FROM merchant_stores WHERE name LIKE $1)", ["%" + run]);
    await db.query("DELETE FROM merchant_stores WHERE name LIKE $1", ["%" + run]);
    await db.query("DELETE FROM merchant_users WHERE email=$1", [email]);
    await closePool();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
