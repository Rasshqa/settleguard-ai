// Ukur gerak kanvas 3D workspace: bandingkan hash dua tangkapan 1,5 dtk saat motion normal vs reduce.
const { chromium } = require("playwright");
const crypto = require("node:crypto");
const fs = require("node:fs");
const base = "http://127.0.0.1:31588";
const folder = process.env.QA_OUT || ".scratch/f01";

async function run(browser, reduced) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 850 },
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  const out = { reduced };
  try {
    const launch = await ctx.request.post(base + "/api/v1/audits/upload", {
      data: { use_demo: true, preset: "standard" },
    });
    const { thread_id: id } = await launch.json();
    await page.goto(base + "/workspace/" + id, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Tinjau Langkah Berikutnya" }).waitFor();
    await page.waitForTimeout(1500);
    const canvas = page.locator("canvas").first();
    const a = await canvas.screenshot();
    await page.waitForTimeout(1500);
    const b = await canvas.screenshot();
    out.canvasPresent = true;
    out.hashA = crypto.createHash("sha256").update(a).digest("hex").slice(0, 12);
    out.hashB = crypto.createHash("sha256").update(b).digest("hex").slice(0, 12);
    out.identical = out.hashA === out.hashB;
    out.bytes = a.length;
    fs.writeFileSync(`${folder}/core3d-${reduced ? "reduced" : "normal"}-a.png`, a);
    fs.writeFileSync(`${folder}/core3d-${reduced ? "reduced" : "normal"}-b.png`, b);
  } catch (e) {
    out.error = String(e).slice(0, 200);
  } finally {
    await ctx.close();
  }
  return out;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-dev-shm-usage"],
  });
  const rows = [await run(browser, false), await run(browser, true)];
  await browser.close();
  console.log(JSON.stringify(rows, null, 1));
})();
