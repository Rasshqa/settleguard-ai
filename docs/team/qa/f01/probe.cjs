// Revisi review #4: matriks landing 1280px reduced-motion + ulang run bukti di branch terbaru.
const { chromium } = require("playwright");
const fs = require("node:fs");
const base = "http://127.0.0.1:31588";
const folder = process.env.QA_OUT || ".scratch/f01";
fs.mkdirSync(folder, { recursive: true });

const rows = [];

async function landingProbe(browser, width, reduced) {
  const ctx = await browser.newContext({
    viewport: { width, height: 850 },
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  const row = { width, reduced };
  const failed = [];
  page.on("response", (r) => r.status() >= 400 && failed.push(r.status() + " " + r.url()));
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  try {
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(2500);
    row.title = await page.title();
    row.canvas = await page.evaluate(() => !!document.querySelector("canvas"));
    row.overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    row.scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    row.htmlAnim = await page.evaluate(() => {
      const el = document.querySelector("[class*='animate'], [style*='animation']");
      if (!el) return null;
      return getComputedStyle(el).animationName;
    });
    // apakah ada tombol pause/animasi yang terekspos
    row.controls = await page.evaluate(() =>
      [...document.querySelectorAll("button")]
        .map((b) => (b.getAttribute("aria-label") || b.innerText || "").trim())
        .filter(Boolean)
        .slice(0, 16)
    );
    // keyboard: 10 tab stop + indikator fokus
    const tabs = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      tabs.push(
        await page.evaluate(() => {
          const el = document.activeElement;
          if (!el) return null;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            tag: el.tagName,
            name: (el.getAttribute("aria-label") || el.innerText || "").trim().slice(0, 34),
            focusVisible:
              cs.boxShadow !== "none" ||
              (cs.outlineStyle !== "none" && cs.outlineWidth !== "0px"),
            size: Math.round(r.width) + "x" + Math.round(r.height),
          };
        })
      );
    }
    row.tabStops = tabs;
    row.focusAllVisible = tabs.every((t) => t && t.focusVisible);
    row.failed = failed;
    row.pageErrors = pageErrors;
    await page.screenshot({
      path: `${folder}/landing-${width}${reduced ? "-reduced" : ""}.png`,
      animations: "disabled",
    });
  } catch (e) {
    row.error = String(e).slice(0, 200);
  } finally {
    await ctx.close();
  }
  rows.push(row);
}

async function workspaceProbe(browser, width, preset, reduced) {
  const ctx = await browser.newContext({
    viewport: { width, height: 850 },
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  const row = { kind: "workspace", width, preset, reduced };
  const failed = [];
  page.on("response", (r) => r.status() >= 400 && failed.push(r.status() + " " + r.url()));
  try {
    const launch = await ctx.request.post(base + "/api/v1/audits/upload", {
      data: { use_demo: true, preset },
    });
    row.launch = launch.status();
    const { thread_id: id } = await launch.json();
    row.threadId = id;
    await page.goto(base + "/workspace/" + id, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Tinjau Langkah Berikutnya" }).waitFor();
    await page.waitForTimeout(1200);
    row.canvas = await page.evaluate(() => !!document.querySelector("canvas"));
    row.overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    const lite = page.getByRole("button", { name: /Gunakan tampilan/ }).first();
    if (await lite.isVisible()) {
      await lite.click();
      await page.waitForTimeout(400);
      row.afterToggle = await page.evaluate(() => ({
        canvas: !!document.querySelector("canvas"),
        ls: localStorage.getItem("settleguard_2d_lite"),
      }));
    }
    row.failed = failed;
  } catch (e) {
    row.error = String(e).slice(0, 200);
  } finally {
    await ctx.close();
  }
  rows.push(row);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-dev-shm-usage", "--disable-gpu"],
  });
  try {
    await landingProbe(browser, 1280, false);
    await landingProbe(browser, 1280, true);
    await landingProbe(browser, 390, false);
    await landingProbe(browser, 390, true);
    await workspaceProbe(browser, 1280, "standard", false);
    await workspaceProbe(browser, 1280, "standard", true);
    await workspaceProbe(browser, 390, "standard", false);
    await workspaceProbe(browser, 1280, "schema_drift", false);
  } finally {
    await browser.close();
  }
  fs.writeFileSync(folder + "/revisi.json", JSON.stringify(rows, null, 2));
  for (const r of rows) {
    console.log(
      JSON.stringify({
        k: r.kind || "landing",
        w: r.width,
        reduced: r.reduced,
        preset: r.preset,
        canvas: r.canvas,
        overflow: r.overflow,
        focusAll: r.focusAllVisible,
        controls: r.controls ? r.controls.length : undefined,
        failed: r.failed && r.failed.length,
        err: r.error,
      })
    );
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
