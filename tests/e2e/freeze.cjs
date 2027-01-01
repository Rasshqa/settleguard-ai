// Run against the integrated build on a disposable loopback database only.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = "http://127.0.0.1:31588";
const folder = process.env.QA_OUT || ".scratch/qa";
fs.mkdirSync(folder, {recursive:true});

// Keep Secure session cookies in Chromium, including on HTTP loopback.
async function read(page, path, expectedStatus = 200) {
  const result = await page.evaluate(async path => {
    const response = await fetch(path, { mode: "same-origin", redirect: "error", cache: "no-store" });
    const type = response.headers.get("content-type");
    const body = type?.startsWith("application/json")
      ? await response.json()
      : { type, bytes: (await response.arrayBuffer()).byteLength };
    return { status: response.status, body };
  }, path);
  assert.equal(result.status, expectedStatus, path);
  return result.body;
}

async function run(browser, { width, preset, scenario, entry, button }) {
  const ctx = await browser.newContext({viewport:{width,height:850}, reducedMotion:"reduce"});
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.name));
  page.on("dialog", d => d.accept());
  page.setDefaultTimeout(15000);
  try {
    await page.goto(base + entry, { waitUntil: "domcontentloaded" });
    const section = entry === "/" ? page.getByRole("region", { name: /Ke mana larinya/ }) : page;
    const [launch] = await Promise.all([
      page.waitForResponse(r => r.url() === base + "/api/v1/audits/upload" && r.request().method() === "POST"),
      section.getByRole("button", { name: button, exact: true }).click()
    ]);
    assert.equal(launch.status(), 201, button);
    const { thread_id: id, batch_id: batchId, preset_type } = await launch.json();
    assert.equal(preset_type, preset);
    await page.waitForURL(base + "/workspace/" + encodeURIComponent(id));
    const state = () => read(page, "/api/v1/audits/" + id + "/state");
    const review = page.getByRole("button",{name:"Tinjau Langkah Berikutnya"});
    await review.waitFor();
    const initial = await state();
    assert.equal(initial.batch.id, batchId);
    assert.equal(initial.batch.preset_type, preset);
    const summary = initial.deterministic_summary;
    assert.equal(summary.total_leakage_idr, summary.admin_discount_leakage_idr +
      summary.cod_return_leakage_idr + summary.shipping_discrepancy_idr);
    const shipping = initial.findings.filter(f=>f.finding_type==="SHIPPING_DISCREPANCY");
    if (scenario === "shipping") {
      assert.equal(shipping.length,3);
      assert.equal(summary.shipping_discrepancy_idr,81000);
    }
    if (scenario === "leakage") {
      assert.ok(summary.admin_discount_leakage_idr + summary.cod_return_leakage_idr > 0);
      assert.equal(shipping.length,0);
      assert.equal(summary.shipping_discrepancy_idr,0);
    }
    const lite = page.getByRole("button",{name:"Gunakan tampilan ringan 2D"}).first();
    if (await lite.isVisible()) {
      await lite.click();
      await page.getByRole("button",{name:"Gunakan tampilan 3D"}).first().waitFor();
      console.log(scenario,"2D confirmed");
    }
    const decisions = [];
    for (let i=0; i<3; i++) {
      if (scenario==="recover") await page.reload({waitUntil:"domcontentloaded"});
      await review.focus();
      await page.keyboard.press("Enter");
      const approve = page.getByRole("button",{name:"Setujui",exact:true});
      await approve.waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(i===0) await page.screenshot({path:folder+"/"+scenario+".png",animations:"disabled"});
      const edit = scenario==="recover" && i===0;
      const reject = scenario==="recover" && i===1;
      if(edit) await page.locator("textarea").first().fill("Peninjauan manual untuk pesanan sintetis.");
      const action = edit ? "Simpan Perubahan" : reject ? "Lewati" : "Setujui";
      const [response] = await Promise.all([
        page.waitForResponse(r=>r.url().endsWith("/resolve"),{timeout:15000}),
        page.getByRole("button",{name:action,exact:true}).click()
      ]);
      assert.equal(response.status(),200);
      decisions.push(edit?"EDITED":reject?"REJECTED":"APPROVED");
      await page.reload({waitUntil:"domcontentloaded"});
    }
    const data = await state();
    assert.equal(data.batch.status,"COMPLETED");
    assert.deepEqual(data.hitl_approvals.map(a=>a.decision),decisions);
    for (const a of data.hitl_approvals) {
      const rejected = a.decision === "REJECTED";
      const doc = await read(page, "/api/v1/documents/" + a.id + "/download", rejected ? 409 : 200);
      if (!rejected) {
        assert.ok(doc.bytes > 0);
        assert.match(doc.type, a.gate_type === "GATE_3_SKU_PRICING" ? /^text\/csv/ : /^application\/pdf/);
      }
    }
    const verify = await read(page, "/api/v1/audit-logs/verify?batch_id=" + batchId);
    assert.equal(verify.valid, true);
    assert.deepEqual(errors,[]);
    console.log(scenario,width,preset,summary.total_leakage_idr,summary.shipping_discrepancy_idr,decisions.join(","));
  } finally { await ctx.close(); }
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:["--disable-dev-shm-usage","--disable-gpu"]});
  try {
    await run(browser, {
      width: 1280, preset: "schema_drift", scenario: "leakage", entry: "/workspace", button: "Cek variasi kolom"
    });
    await run(browser, {
      width: 1280, preset: "standard", scenario: "shipping", entry: "/workspace", button: "Cek laporan standar"
    });
    await run(browser, {
      width: 390, preset: "standard", scenario: "recover", entry: "/", button: "Coba data contoh"
    });
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
