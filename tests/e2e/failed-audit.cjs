// Same disposable loopback setup as freeze.cjs. Only change the synthetic batch.
const { chromium } = require("playwright");
const { Client } = require("pg");
const assert = require("node:assert/strict");

async function run() {
  const url = new URL(process.env.DATABASE_URL);
  assert(["localhost", "127.0.0.1"].includes(url.hostname));
  assert(/^\/\w+_test$/.test(url.pathname) && !url.search && !url.hash);
  const db = new Client({ connectionString: url.href });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await db.connect();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(15000);
    let streams = 0;
    await page.route("**/api/v1/audits/*/stream", async route => {
      // A transport failure must allow reconnect while the batch is still processing.
      if (++streams === 1) return route.abort();
      const thread = new URL(route.request().url()).pathname.split("/").at(-2);
      const result = await db.query(
        "UPDATE settlement_batches SET status='FAILED' WHERE thread_id=$1 AND status='PROCESSING'",
        [thread]
      );
      assert.equal(result.rowCount, 1);
      await route.continue(); // Real SSE error frame for a failed batch.
    });
    await page.goto("http://127.0.0.1:31588/workspace");
    const demo = page.getByRole("button", { name: "Cek laporan standar" });
    await demo.click();
    await page.getByText(/Koneksi terputus/).waitFor();
    await page.getByRole("button", { name: "Sambungkan kembali" }).click();
    const failed = page.getByRole("heading", { name: "Pemeriksaan gagal" });
    await failed.waitFor();
    assert.equal(await page.getByText("Sambungkan kembali").count(), 0);
    await page.reload();
    await failed.waitFor();
    if (process.env.QA_OUT) await page.screenshot({ path: process.env.QA_OUT + "/failed-audit.png" });
    assert.equal(streams, 2);
    await page.getByRole("link", { name: "Cek Baru" }).click();
    await demo.waitFor();
  } finally {
    await browser.close();
    await db.end();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
