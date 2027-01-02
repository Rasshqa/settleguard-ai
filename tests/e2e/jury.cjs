// Start an isolated HTTPS server from the local build. No test hooks in the application.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const { chromium } = require("playwright");
const db = new URL(process.env.DATABASE_URL);
assert(["localhost", "127.0.0.1"].includes(db.hostname) && /^\/\w+_test$/.test(db.pathname) && !db.search && !db.hash);
const base = "https://127.0.0.1:31611";
Object.assign(process.env, {
  NODE_ENV: "production", MERCHANT_ORIGIN: base, RATE_LIMIT_SALT: randomUUID(),
  MERCHANT_GOOGLE_ID: "", MERCHANT_GOOGLE_SECRET: "", MERCHANT_MAIL_URL: "", MERCHANT_MAIL_KEY: "",
  GEMINI_API_KEY: "synthetic-disabled", BITESHIP_API_KEY: "synthetic-disabled",
});

async function run() {
  let external = 0;
  global.fetch = async () => { external++; throw Error("Unexpected provider request"); };
  const app = require("next")({ dev: false, hostname: "127.0.0.1", port: 31611 });
  await app.prepare();
  const server = require("node:https").createServer({
    cert: fs.readFileSync(process.env.QA_CERT), key: fs.readFileSync(process.env.QA_KEY),
  }, app.getRequestHandler());
  await new Promise(resolve => server.listen(31611, "127.0.0.1", resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(30000);
    const button = name => page.getByRole("button", { name, exact: true });
    await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    async function submitPair() {
      await page.goto(base);
      await page.getByRole("link", {name:"Coba Demo",exact:true}).click();
      await page.getByLabel("Contoh",{exact:true}).selectOption("return");
      await page.getByLabel("Format",{exact:true}).selectOption("xlsx");
      await button("Buat paket").click();
      for (const label of ["pesanan","pencairan"]) {
        const [file] = await Promise.all([page.waitForEvent("download"),page.getByText("Unduh " + label,{exact:true}).click()]);
        await page.getByLabel("Unggah " + label).setInputFiles({name:file.suggestedFilename(),mimeType:"application/octet-stream",buffer:fs.readFileSync(await file.path())});
      }
      const [upload] = await Promise.all([page.waitForResponse(r=>r.url().endsWith("/audits/upload")),button("Unggah dan periksa").click()]);
      return upload;
    }
    const upload = await submitPair();
    assert.equal(upload.status(),201);
    await page.waitForURL("**/workspace/sg-jury-*");
    page.on("dialog", d=>d.accept());
    for (let i=0;i<3;i++) {
      await page.getByRole("button", { name: "Tinjau Langkah Berikutnya" }).click();
      const dialog = page.getByRole("dialog");
      assert.equal(await dialog.getByText("Simpan Perubahan").count(),0);
      const [res] = await Promise.all([
        page.waitForResponse(r=>r.url().endsWith("/resolve")),
        dialog.getByRole("button",{name:"Setujui",exact:true}).click(),
      ]);
      assert.equal(res.status(),200);
      await page.reload();
    }
    const thread = new URL(page.url()).pathname.split("/").at(-1);
    const state = await (await page.request.get(base + "/api/v1/audits/" + thread + "/state")).json();
    assert.equal(state.batch.status,"COMPLETED");
    assert.equal(state.deterministic_summary.total_leakage_idr,10801);
    assert.equal(state.deterministic_summary.cod_return_leakage_idr,6001);
    assert.equal(state.hitl_approvals.length,3);
    for (const gate of state.hitl_approvals) {
      const doc = await page.request.get(base+"/api/v1/documents/"+gate.id+"/download");
      assert.equal(doc.status(),200);
      assert((await doc.body()).length>0);
    }
    await page.getByRole("tab",{name:/Riwayat/}).click();
    const [verified] = await Promise.all([page.waitForResponse(r=>r.url().includes("/audit-logs/verify?")),button("Cek Keaslian Riwayat").click()]);
    assert.equal((await verified.json()).valid,true);
    const client = new (require("pg").Client)({connectionString:db.href});
    await client.connect();
    try {
      const count = async () => (await client.query("SELECT count(*) FROM settlement_batches WHERE store_id IS NULL")).rows[0].count;
      const used = await count();
      process.env.SG_GUEST_BATCH_LIMIT = used;
      assert.equal((await submitPair()).status(),503);
      await page.getByText(/Kapasitas audit demo sudah penuh/).waitFor();
      await page.goto(base);
      const [preset] = await Promise.all([page.waitForResponse(r=>r.url().endsWith("/audits/upload")),
        button("Coba data contoh").first().click()]);
      assert.equal(preset.status(),503);
      await page.getByText(/Kapasitas audit demo sudah penuh/).first().waitFor();
      assert.equal(await count(),used);
      console.log("Full capacity blocked both entry points without another batch");
    } finally { await client.end(); }
    assert.equal(external,0);
    console.log("Jury XLSX COMPLETED 10801, COD 6001, 3 documents, verified trail, zero external fetch");
  } finally {
    await browser.close();
    server.close();
    await app.close();
  }
}
run().then(() => process.exit(0), err => { console.error(err); process.exit(1); });
