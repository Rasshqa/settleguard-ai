// Run against the integrated build on a disposable loopback database only.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = "http://127.0.0.1:31588";
const folder = process.env.QA_OUT || ".scratch/qa";
fs.mkdirSync(folder, {recursive:true});

async function run(browser, width, preset, scenario) {
  const ctx = await browser.newContext({viewport:{width,height:850}, reducedMotion:"reduce"});
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.name));
  page.on("dialog", d => d.accept());
  page.setDefaultTimeout(15000);
  try {
    const launch = await ctx.request.post(base+"/api/v1/audits/upload", {data:{use_demo:true,preset}});
    assert.equal(launch.status(),201);
    const {thread_id:id} = await launch.json();
    const link = base+"/workspace/"+id;
    const state = async () => (await ctx.request.get(base+"/api/v1/audits/"+id+"/state")).json();
    await page.goto(link, {waitUntil:"domcontentloaded"});
    const review = page.getByRole("button",{name:"Tinjau Langkah Berikutnya"});
    await review.waitFor();
    const initial = await state();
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
      const doc = await ctx.request.get(base+"/api/v1/documents/"+a.id+"/download");
      assert.equal(doc.status(),a.decision==="REJECTED"?409:200);
      if (doc.ok()) assert.ok((await doc.body()).length>0);
    }
    const verify = await ctx.request.get(base+"/api/v1/audit-logs/verify?batch_id="+data.batch.id);
    assert.equal((await verify.json()).valid,true);
    assert.deepEqual(errors,[]);
    console.log(scenario,width,preset,summary.total_leakage_idr,summary.shipping_discrepancy_idr,decisions.join(","));
  } finally { await ctx.close(); }
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:["--disable-dev-shm-usage","--disable-gpu"]});
  try {
    await run(browser,1280,"schema_drift","leakage");
    await run(browser,1280,"standard","shipping");
    await run(browser,390,"standard","recover");
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
