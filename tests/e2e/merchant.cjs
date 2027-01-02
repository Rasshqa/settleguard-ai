// Run with node --import tsx on a disposable local database. See README.md.
require("../test-db.ts");
const { chromium } = require("playwright");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const XLSX = require("xlsx");
const { getPool, closePool } = require("../../src/lib/db/pool.ts");
const { challenge, setPassword } = require("../../src/lib/merchant/identity.ts");

async function review(page, base, initial, seed) {
  page.on("dialog", d => d.accept());
  const decisions = [seed === "1" ? "EDITED" : "APPROVED", "REJECTED", "APPROVED"];
  for (const [i, decision] of decisions.entries()) {
    await page.getByRole("button", { name: "Tinjau Langkah Berikutnya" }).click();
    const dialog = page.getByRole("dialog");
    if (decision === "EDITED") await dialog.locator("textarea").first().fill("Klaim biaya pesanan sintetis setelah pemeriksaan manual.");
    if (i === 1) await dialog.getByText(/Profil pajak belum lengkap/).waitFor();
    const name = { EDITED: "Simpan Perubahan", REJECTED: "Lewati", APPROVED: "Setujui" }[decision];
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith("/resolve")),
      dialog.getByRole("button", { name, exact: true }).click(),
    ]);
    assert.equal(res.status(), 200);
    const body = res.request().postDataJSON();
    assert.equal(body.proposal_hash, initial.hitl_approvals[i].proposal_hash);
    assert.equal(body.proposal_version, initial.hitl_approvals[i].proposal_version);
    if (decision === "EDITED") assert.match(body.revision_hash, /^[a-f0-9]{64}$/);
    if (seed === "1") {
      await page.reload({ waitUntil: "domcontentloaded" });
    } else {
      await dialog.getByRole("button", { name: "Tutup panel tinjauan" }).click();
      await dialog.waitFor({ state: "hidden" });
    }
  }
  await page.getByText("Tinjauan selesai", { exact: true }).waitFor();
  assert.equal(await page.getByText(/riwayat terverifikasi/i).count(), 0);
  if (process.env.QA_OUT) await page.screenshot({ path: process.env.QA_OUT + "/review-" + seed + ".png", fullPage: true });
  const api = base + "/api/v1";
  const result = await (await page.request.get(api + "/audits/" + initial.batch.thread_id + "/state")).json();
  assert.equal(result.batch.status, "COMPLETED");
  assert.deepEqual(result.hitl_approvals.map(g => g.decision), decisions);
  assert.equal(result.deterministic_summary.total_leakage_idr, initial.deterministic_summary.total_leakage_idr);
  for (const gate of result.hitl_approvals) {
    const url = "/api/v1/documents/" + gate.id + "/download";
    const doc = await page.request.get(base + url);
    const allowed = gate.decision !== "REJECTED";
    assert.equal(doc.status(), allowed ? 200 : 409);
    assert.equal(await page.locator('a[href="' + url + '"]').count(), allowed ? 1 : 0);
    if (allowed) assert((await doc.body()).length > 0);
  }
  await page.getByRole("tab", { name: /Riwayat/ }).click();
  const [verified] = await Promise.all([
    page.waitForResponse(r => r.url().includes("/audit-logs/verify?")),
    page.getByRole("button", { name: "Cek Keaslian Riwayat" }).click(),
  ]);
  assert.equal((await verified.json()).valid, true);
  await page.getByText("Semua catatan asli dan utuh").waitFor();
  console.log(seed, result.batch.status, decisions.join("/"), "verified");
}

async function run() {
  const base = process.env.MERCHANT_ORIGIN;
  assert.match(base, /^https?:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const run = randomUUID();
  const email = run + "@example.test";
  const peerEmail = "peer-" + email;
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
    await setPassword(token, "verify", password);
    await challenge(peerEmail, "verify");
    await setPassword(token, "verify", password);
    global.fetch = original;
    for (const role of ["Owner", "Accountant", "Viewer"]) {
      await db.query(`WITH shop AS (INSERT INTO merchant_stores(name) VALUES ($1) RETURNING id)
        INSERT INTO store_memberships(store_id,user_id,role)
        SELECT shop.id,u.id,$2 FROM shop,merchant_users u WHERE u.email=$3`, [role + run, role, email]);
    }
    // Second account reviews the accountant's store and can only read the first store.
    for (const [shop, role] of [["Accountant", "Owner"], ["Owner", "Viewer"]]) {
      await db.query(`INSERT INTO store_memberships(store_id,user_id,role)
        SELECT s.id,u.id,$1 FROM merchant_stores s, merchant_users u WHERE s.name=$2 AND u.email=$3`,
        [role, shop + run, peerEmail]);
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(20000);
    await page.goto(base + "/workspace");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Kata sandi").fill(password);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    const peer = await browser.newPage({ ignoreHTTPSErrors: true });
    await peer.goto(base + "/workspace");
    await peer.getByLabel("Email", { exact: true }).fill(peerEmail);
    await peer.getByLabel("Kata sandi").fill(password);
    await peer.getByRole("button", { name: "Masuk", exact: true }).click();
    const picker = page.getByRole("combobox", { name: "Pilih toko" });
    const choose = role => picker.selectOption({ label: role + run + " · " + role });
    await choose("Viewer");
    assert.equal(await page.getByRole("button", { name: "Cek laporan standar" }).count(), 0);
    await page.getByText(/Viewer hanya/).waitFor();
    assert.equal(await page.locator('input[type=file]').count(), 0);
    const cookie = (await page.context().cookies()).find(item => item.name.endsWith("sg-merchant"));
    assert(cookie.httpOnly && cookie.sameSite === "Strict");
    if (base.startsWith("https:")) assert(cookie.secure && cookie.name.startsWith("__Host-"));
    const fs = require("node:fs/promises");
    const download = async name => {
      const [file] = await Promise.all([page.waitForEvent("download"),
        page.getByRole("link", { name, exact: true }).click()]);
      return { name: file.suggestedFilename(), buffer: await fs.readFile(await file.path()),
        mimeType: "application/octet-stream" };
    };
    const count = async () => (await db.query(
      "SELECT count(*) FROM settlement_batches WHERE store_id IN (SELECT id FROM merchant_stores WHERE name LIKE $1)",
      ["%" + run])).rows[0].count;
    const seen = new Set();
    // Hand-calculated fixtures: gross, excess admin, COD fees, estimated withholding.
    // No production generator or audit functions are used to calculate expectations.
    for (const [role, ext, seed, market, gross, admin, cod, tax] of [
      ["Owner", "csv", "1", "shopee", 270000, 4800, 6001, 850],
      ["Accountant", "xlsx", "2", "tiktok_shop", 290000, 4550, 6002, 950],
      ["Owner", "csv", "7", "shopee", 390000, 9600, 6007, 1450],
    ]) {
      await Promise.all([page.waitForResponse(res => res.url().endsWith("/stores") && res.status() === 204), choose(role)]);
      const before = await count();
      const format = ext.toUpperCase();
      const template = await download("Unduh templat " + format);
      const rows = file => XLSX.utils.sheet_to_json(XLSX.read(file.buffer, { type: "buffer" }).Sheets[
        ext === "csv" ? "Sheet1" : "Laporan"], { header: 1 });
      assert.equal(rows(template).length, 1);
      assert.equal(rows(template)[0].length, 16);
      await page.getByLabel(/Nomor contoh/).fill(seed);
      const file = await download("Unduh contoh " + format);
      assert.equal(await count(), before);
      const records = rows(file);
      assert.equal(records.length, 4);
      assert.deepEqual([...records[0]].sort(), [...rows(template)[0]].sort());
      assert(!seen.has(JSON.stringify(records)));
      seen.add(JSON.stringify(records));
      await page.getByRole("combobox", { name: "Marketplace" }).selectOption(market);
      await page.getByLabel("Omzet sebelum laporan (Rp)").fill("499900000");
      await page.getByLabel("Target margin (%)").fill("15");
      await page.getByLabel("File laporan").setInputFiles(file);
      if (seed === "1") {
        const buffer = await require("sharp")({ create: { width: 32, height: 24, channels: 3, background: "red" } }).png().toBuffer();
        await page.getByLabel("Foto bukti").setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer });
        await page.getByAltText("Pratinjau foto bukti").waitFor();
        await page.getByLabel("ID pesanan pada foto").fill("CONTOH-1-2");
      }
      if (process.env.QA_OUT) await page.screenshot({ path: process.env.QA_OUT + "/merchant-" + ext + ".png" });
      const uploaded = page.waitForResponse(res => res.url().endsWith("/audits/upload"));
      await page.getByRole("button", { name: "Unggah dan periksa" }).click();
      const res = await uploaded;
      assert.match(res.request().headers()["content-type"], /^multipart\/form-data/);
      assert.equal(res.status(), 201);
      await page.waitForURL(base + "/workspace/*");
      const thread_id = new URL(page.url()).pathname.split("/").at(-1);
      await page.getByText("0 dari 3 langkah selesai").waitFor();
      const state = await (await page.request.get(base + "/api/v1/audits/" + thread_id + "/state")).json();
      if (seed === "1") {
        await page.getByText(/Bukti unggahan toko/).click();
        await page.getByAltText("Bukti ongkir atau retur dari toko").waitFor();
        assert.doesNotMatch(JSON.stringify(state), /data:image/);
      }
      assert.equal(state.batch.status, "WAITING_HITL");
      assert.equal(state.batch.store_name, role + run);
      const summary = state.deterministic_summary;
      assert.equal(summary.gross_revenue_idr, gross);
      assert.equal(summary.ytd_total_revenue_idr, 499900000 + gross);
      assert.equal(summary.estimated_pph22_idr, tax);
      assert.equal(summary.total_leakage_idr, admin + cod);
      assert.equal(state.store_context.target_margin_bps, 1500);
      assert.equal(state.transactions.length, 3);
      assert.deepEqual(state.findings.map(f => [f.finding_type, f.discrepancy_idr]).sort(),
        [["ADMIN_DISCOUNT_MISSING", admin], ["COD_RETURN_OVERCHARGE", cod]]);
      if (seed !== "7") {
        const peerRole = role === "Owner" ? "Viewer" : "Owner";
        await Promise.all([
          peer.waitForResponse(res => res.url().endsWith("/stores") && res.status() === 204),
          peer.getByRole("combobox", { name: "Pilih toko" }).selectOption({ label: role + run + " · " + peerRole }),
        ]);
        await peer.goto(page.url());
        const reader = role === "Owner" ? peer : page;
        await reader.getByText(/Menunggu keputusan Owner/).waitFor();
        await reader.getByRole("button", { name: /1. Surat Klaim/ }).click();
        await reader.getByRole("dialog").waitFor();
        assert.equal(await reader.getByRole("button", { name: /^(Setujui|Lewati|Simpan Perubahan)$/ }).count(), 0);
        assert(await reader.locator("textarea").first().evaluate(el => el.readOnly));
        await review(role === "Owner" ? page : peer, base, state, seed);
        await reader.reload();
        await reader.getByRole("link", { name: /Unduh Surat Klaim/ }).waitFor();
        await peer.goto(base + "/workspace");
      } else {
        await review(page, base, state, seed);
      }
      await page.goto(base + "/workspace");
    }
    const previous = await picker.inputValue();
    const oldLink = await page.getByRole("link", { name: "Riwayat audit toko" }).getAttribute("href");
    await Promise.all([page.waitForResponse(res => res.url().endsWith("/stores") && res.status() === 204), choose("Viewer")]);
    await page.getByText(/Viewer hanya/).waitFor();
    assert.notEqual(await picker.inputValue(), previous);
    await page.getByRole("link", { name: "Riwayat audit toko" }).click();
    await page.getByText(/Belum ada audit/).waitFor();
    const stale = await page.request.get(base + oldLink);
    assert(!(await stale.text()).includes("Buka detail audit"));
    await page.goto(base + "/workspace");
    await page.getByRole("button", { name: "Keluar" }).click();
    await page.getByLabel("Kata sandi").waitFor();
    assert.equal((await page.request.get(base + "/api/v1/stores")).status(), 401);
  } finally {
    global.fetch = original;
    await browser?.close();
    await db.query("DELETE FROM settlement_batches WHERE store_id IN (SELECT id FROM merchant_stores WHERE name LIKE $1)", ["%" + run]);
    await db.query("DELETE FROM merchant_stores WHERE name LIKE $1", ["%" + run]);
    await db.query("DELETE FROM merchant_users WHERE email IN ($1,$2)", [email, peerEmail]);
    await closePool();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
