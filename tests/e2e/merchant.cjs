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
      ["Accountant", "csv", "3", "shopee", 310000, 6400, 6003, 1050],
      ["Owner", "csv", "5", "shopee", 350000, 8000, 6005, 1250],
      ["Owner", "csv", "7", "shopee", 390000, 9600, 6007, 1450],
    ]) {
      await Promise.all([page.waitForResponse(res => res.url().endsWith("/stores") && res.status() === 204), choose(role)]);
      const before = await count();
      if (seed === "1") {
        await page.getByText("Bandingkan pencairan marketplace dan kredit bank").click();
        await page.getByLabel("Payout marketplace").setInputFiles(await download("Unduh contoh payout"));
        await page.getByLabel("Mutasi bank").setInputFiles(await download("Unduh contoh bank"));
        await page.getByRole("button", { name: "Bandingkan payout" }).click();
        await page.getByText("Nominal sesuai · Selisih Rp0").waitFor();
        await page.getByText("Perlu verifikasi · Selisih −Rp1").waitFor();
        assert.equal(await count(), before);
        console.log("Payout preview 0/-1, no batch");
      }
      const format = ext.toUpperCase();
      const template = await download("Unduh templat " + format);
      const rows = file => XLSX.utils.sheet_to_json(XLSX.read(file.buffer, { type: "buffer" }).Sheets[
        ext === "csv" ? "Sheet1" : "Detail"], { header: 1 });
      assert.equal(rows(template).length, 1);
      assert.equal(rows(template)[0].length, 16);
      await page.getByLabel(/Nomor contoh/).fill(seed);
      const file = await download("Unduh contoh " + format);
      assert.equal(await count(), before);
      const records = rows(file).slice(ext === "csv" ? 0 : 3);
      assert.equal(records.length, 4);
      assert.deepEqual([...records[0]].sort(), [...rows(template)[0]].sort());
      assert(!seen.has(JSON.stringify(records)));
      seen.add(JSON.stringify(records));
      await page.getByRole("combobox", { name: "Marketplace" }).selectOption(market);
      await page.getByLabel("Omzet sebelum laporan (Rp)").fill("499900000");
      await page.getByLabel("Target margin (%)").fill("15");
      if (seed !== "7" && seed !== "3") {
        const book = XLSX.read(file.buffer, { type: "buffer", raw: true });
        const tab = ext === "csv" ? "Sheet1" : "Detail";
        const matrix = XLSX.utils.sheet_to_json(book.Sheets[tab], { header: 1, defval: "" });
        const start = ext === "csv" ? 0 : 3;
        const renamed = { order_id: "Nomor Pesanan", gross_amount_idr: "Nilai Dagang", admin_fee_idr: "Admin Fee" };
        matrix[start] = matrix[start].map(h => renamed[h] || h);
        for (const row of matrix.slice(start)) row.reverse();
        book.Sheets[tab] = XLSX.utils.aoa_to_sheet(matrix);
        file.buffer = XLSX.write(book, { type: "buffer", bookType: ext });
      }
      if (seed === "3") {
        const matrix = file.buffer.toString().trim().split(/\r?\n/).map(row => row.split(","));
        const orders = matrix.map(row => [...row.slice(0, 7), ...row.slice(10)]);
        orders[0][1] = "Nomor Pesanan";
        const release = delta => {
          const book = XLSX.utils.book_new();
          const rows = matrix.slice(1).reverse().map(row =>
            [...row.slice(0, 3), row[5], ...row.slice(7, 10), "RELEASED"]);
          rows[0][6] = String(Number(rows[0][6]) + delta);
          XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Total", 310000]]), "Summary");
          XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Settlement"], [
            "platform", "Order Number", "sku", "Bruto Final", "Admin Fee", "ongkir", "net payout", "Settlement Status"
          ], ...rows]), "Detail");
          return { name: "release.xlsx", mimeType: file.mimeType, buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) };
        };
        await page.getByLabel(/Pesanan dan pencairan terpisah/).check();
        await page.getByLabel("Tempel tabel pesanan").check();
        await page.getByRole("textbox", { name: /Tabel pesanan/ }).fill(orders.map(r => r.join("\t")).join("\n"));
        await page.getByLabel(/Saya sudah memeriksa/).check();
        for (const delta of [1, 0]) {
          await page.getByLabel("File pencairan").setInputFiles(release(delta));
          await page.getByLabel("Lembar detail transaksi").selectOption("Detail");
          assert.equal(await page.getByRole("region", { name: "Pratinjau rekonsiliasi" }).count(), 0);
          const panel = page.getByRole("group", { name: "2. Pencairan" });
          await panel.getByLabel("Penjualan bruto").selectOption("Bruto Final");
          await panel.getByLabel(/Saya sudah memeriksa/).check();
          if (delta) {
            await page.getByRole("button", { name: "Unggah dan periksa" }).click();
            const preview = page.getByRole("region", { name: "Pratinjau rekonsiliasi" });
            await preview.getByText("Selisih bersih +Rp1").waitFor();
            await preview.getByText(/Pesanan tempel baris 4 .*Pencairan Detail baris 3/).waitFor();
            await preview.getByText(/Acuan bersih Rp100.000 .*Dana bersih dilaporkan Rp100.001/).waitFor();
            assert.equal(await page.getByLabel("File pencairan").evaluate(el => el.files.length), 1);
            assert.equal(await count(), before);
          }
        }
      } else {
        if (seed === "5" || seed === "7") {
          file.name = seed === "5" ? "order.tsv" : "order.txt";
          file.mimeType = seed === "5" ? "text/tab-separated-values" : "text/plain";
          file.buffer = Buffer.from("\uFEFF" + file.buffer.toString().replace(/^\uFEFF/, "").replaceAll(",", "\t"));
        }
        await page.getByLabel("File laporan").setInputFiles(file);
      }
      if (ext === "xlsx") {
        const sheet = page.getByRole("combobox", { name: "Lembar detail transaksi" });
        const submit = page.getByRole("button", { name: "Unggah dan periksa" });
        await sheet.waitFor();
        assert(await submit.isDisabled());
        await sheet.selectOption("Summary");
        await page.getByText(/bukan ringkasan/).waitFor();
        assert(await submit.isDisabled());
        await sheet.selectOption("Detail");
        await page.getByText(/baris 4 .*3 transaksi .*000123456789012345672/).waitFor();
        assert.equal(await count(), before);
      }
      if (seed !== "7" && seed !== "3") {
        const grossField = page.getByRole("combobox", { name: "Penjualan bruto" });
        await grossField.waitFor();
        assert.equal(await page.getByRole("combobox", { name: "Biaya admin" }).inputValue(), "Admin Fee");
        await grossField.selectOption("Admin Fee");
        assert(await page.getByRole("button", { name: "Unggah dan periksa" }).isDisabled());
        await grossField.selectOption("Nilai Dagang");
        await page.getByLabel(/Saya sudah memeriksa/).check();
        assert.equal(await count(), before);
      }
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
      if (seed !== "7" && seed !== "3") {
        const source = await db.query("SELECT store_context->'_ingest'->'provenance' AS src FROM settlement_batches WHERE thread_id=$1", [thread_id]);
        const { src } = source.rows[0];
        assert.equal(src.sheet, ext === "csv" ? null : "Detail");
        assert.equal(src.header_row, ext === "csv" ? 1 : 4);
        assert.equal(src.columns.gross_amount_idr, "Nilai Dagang");
      }
      if (seed === "3") {
        const { rows } = await db.query("SELECT store_context->'_ingest'->'provenance' AS src FROM settlement_batches WHERE thread_id=$1", [thread_id]);
        assert.equal(rows[0].src.orders.input, "paste");
        assert.equal(rows[0].src.orders.format, "tsv");
        assert.equal(rows[0].src.releases.input, "file");
        assert.equal(rows[0].src.releases.columns.gross_amount_idr, "Bruto Final");
        assert.equal(rows[0].src.releases.sheet, "Detail");
        assert.deepEqual(rows[0].src.links.map(x => x.release), [5, 4, 3]);
      }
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
      if (ext === "xlsx") assert(state.transactions.some(tx => tx.order_id === "000123456789012345672"));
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
      await page.getByRole("link", { name: "Riwayat audit toko" }).click();
      await page.getByRole("link", { name: "Selesai" }).click();
      await page.getByRole("link", { name: "Buka detail audit" }).first().click();
      await page.getByText(/Versi aturan tersimpan .*sg-idr-v1/).waitFor();
      await page.getByText("2 temuan · Potensi selisih Rp" + (admin + cod).toLocaleString("id-ID")).waitFor();
      assert.equal(await page.getByRole("button").count(), 0);
      console.log(role, ext, state.batch.status, "history", admin + cod);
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
