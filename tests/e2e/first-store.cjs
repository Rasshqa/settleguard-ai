// Run with node --import tsx on a disposable local database. See README.md.
require("../test-db.ts");
const { chromium } = require("playwright");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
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
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(20000);
    await page.goto(base + "/workspace");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Kata sandi").fill(password);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    const name = "Kedai " + run;
    await page.getByLabel("Nama toko").fill("  ");
    await page.getByRole("button", { name: "Buat toko" }).click();
    await page.getByText("Isi nama toko.").waitFor();
    await page.getByLabel("Nama toko").fill(name);
    await page.getByRole("button", { name: "Buat toko" }).click();
    await page.getByLabel("File laporan").waitFor();
    const result = await (await page.request.get(base + "/api/v1/stores")).json();
    assert.deepEqual(result.stores, [{ name, role: "Owner", id: result.active_store_id }]);
    await page.reload();
    await page.getByRole("combobox", { name: "Marketplace" }).selectOption("shopee");
    await page.getByLabel("Omzet sebelum laporan (Rp)").fill("499900000");
    await page.getByLabel("Target margin (%)").fill("15");
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("link", { name: "Unduh contoh CSV" }).click(),
    ]);
    await page.getByLabel("File laporan").setInputFiles({
      name: download.suggestedFilename(), mimeType: "text/csv",
      buffer: await require("node:fs/promises").readFile(await download.path()),
    });
    await page.getByRole("button", { name: "Unggah dan periksa" }).click();
    page.on("dialog", d => d.accept());
    for (const action of ["Setujui", "Simpan Perubahan", "Setujui"]) {
      await page.getByRole("button", { name: "Tinjau Langkah Berikutnya" }).click();
      const dialog = page.getByRole("dialog");
      if (action === "Simpan Perubahan") {
        await dialog.getByText(/PDF simulasi saja/).waitFor();
        assert.equal(await dialog.locator("#gate2-npwp").count(), 0);
        assert(await dialog.getByRole("button", { name: "Setujui", exact: true }).isDisabled());
        assert(await dialog.getByRole("button", { name: action }).isDisabled());
        await dialog.getByRole("checkbox", { name: /Gunakan profil contoh/ }).check();
      }
      const [res] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith("/resolve")),
        dialog.getByRole("button", { name: action, exact: true }).click(),
      ]);
      assert.equal(res.status(), 200);
      await page.reload();
    }
    const thread = new URL(page.url()).pathname.split("/").at(-1);
    const state = await (await page.request.get(base + "/api/v1/audits/" + thread + "/state")).json();
    assert.equal(state.batch.status, "COMPLETED");
    assert.equal(state.store_context.owner_name, "Pemilik Sintetis");
    assert.equal(state.store_context.store_name, name);
    assert.equal(state.deterministic_summary.total_leakage_idr, 10801);
    const tax = state.hitl_approvals[1];
    assert.equal(tax.decision, "EDITED");
    const pdf = await page.request.get(base + "/api/v1/documents/" + tax.id + "/download");
    assert.equal(pdf.status(), 200);
    const content = require("node:child_process").execFileSync("pdftotext", ["-", "-"], { input: await pdf.body() }).toString();
    for (const value of ["Pemilik Sintetis", "Jalan Simulasi 00", "00.000.000.0-000.000", "500.170.000", "850"]) assert(content.includes(value), value);
    const verify = await page.request.get(base + "/api/v1/audit-logs/verify?batch_id=" + state.batch.id);
    assert.equal((await verify.json()).valid, true);
    console.log("First store Owner, COMPLETED, simulated tax PDF and audit verified");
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
