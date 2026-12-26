import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";

// Compare the same cover and CSS with the browser itself throttled, separately
// from Lighthouse's simulated timings. The static copy has no interaction code.
const root = process.env.MODU_UX_QA==="1"?".local/modu-qa/regression/":"docs/modu-studio/";
const scenario = async (name) => {
  const { id } = JSON.parse(await readFile(root + "scenario-" + name + ".json", "utf8"));
  assert.match(id, /^[a-z0-9-]+$/);
  return id;
};
const [port = "3492", staticPort = "3491", mode = "default"] = process.argv.slice(2);
assert(["default", "legacy", "pair"].includes(mode));
const legacy = mode === "legacy";
const pair = mode === "pair";
if (legacy || pair) assert.equal(process.env.MODU_UX_QA, "1");
for (const p of [port, staticPort]) assert.match(p, /^\d{4,5}$/);
assert.notEqual(port, staticPort);
const modern = legacy ? "" : await scenario("a");
const stages = legacy ? [
  { name: "prior", url: "http://127.0.0.1:" + staticPort + "/modu-benchmark" },
  { name: "current", url: "http://127.0.0.1:" + port + "/modu-benchmark" },
] : pair ? [
  { name: "first", url: "http://127.0.0.1:" + staticPort + "/" + modern },
  { name: "optimized", url: "http://127.0.0.1:" + port + "/" + modern },
] : [
  { name: "modern", url: "http://127.0.0.1:" + port + "/" + modern },
  { name: "static-modern", url: "http://127.0.0.1:" + staticPort + "/" + modern },
  { name: "many", url: "http://127.0.0.1:" + port + "/" + (await scenario("d")) },
];
const network = {
  offline: false,
  latency: 150,
  downloadThroughput: 200000,
  uploadThroughput: 93750,
  connectionType: "cellular4g",
};
const cpuRate = 4;
const viewport = { width: 390, height: 844 };
const deviceScaleFactor = 2;
for (const { url } of stages) {
  const res = await fetch(url, { redirect: "error" });
  assert(res.ok);
  await res.text();
}
const browser = await chromium.launch({ channel: "msedge", headless: true });
const results = [];
try {
  for (let i = 0; i < (pair ? 6 : 3); i++) {
    // Rotate the starting condition to vary ordering.
    const index = i % stages.length;
    for (const { name, url } of stages.slice(index).concat(stages.slice(0, index))) {
      const page = await browser.newPage({ viewport, locale: "ko-KR", isMobile: true, hasTouch: true, deviceScaleFactor });
      const errors = [];
      const interactive = name !== "static-modern";
      try {
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("response", (r) => {
          if (r.status() >= 400) errors.push(r.status() + " " + r.url());
        });
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
        await cdp.send("Network.emulateNetworkConditions", network);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
        await page.addInitScript(() => {
          const timing = (window.visitorTiming = { menuEffectMs: null, lcpMs: 0 });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              timing.lcpMs = Math.round(entry.startTime);
              timing.largest = entry.element?.className;
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });
          const effects = new MutationObserver(() => {
            if (document.querySelector(".fo-page[data-interactive]")) {
              timing.menuEffectMs = Math.round(performance.now());
              effects.disconnect();
            }
          });
          effects.observe(document, { attributes: true, attributeFilter: ["data-interactive"], subtree: true });
        });
        const response = await page.goto(url);
        assert.equal(response.status(), 200);
        if (interactive) await page.locator(".fo-page[data-interactive]").waitFor();
        await page.waitForFunction(() => window.visitorTiming.lcpMs > 0 && performance.now() >= 3000);
        if (legacy) {
          await page.evaluate(() => document.fonts.ready);
          await page.waitForFunction(() => performance.now() >= 5000);
        }
        const timing = await page.evaluate((legacy) => {
          const image = document.querySelector(".pc-image");
          const cover = performance.getEntriesByName(image.currentSrc);
          const scripts = performance.getEntriesByType("resource").filter((r) => r.name.includes("/modu-visitor/"));
          const fonts = performance.getEntriesByType("resource").filter((r) => r.name.endsWith(".woff2"));
          const sheet = scripts.find((r) => r.name.endsWith(".css"));
          return {
            ...window.visitorTiming,
            ...(legacy && {
              fontCount: fonts.length,
              fontCSSStart: Math.round(sheet?.startTime ?? 0),
              firstFontStart: Math.round(Math.min(...fonts.map((r) => r.startTime))),
              lastFontEnd: Math.round(Math.max(...fonts.map((r) => r.responseEnd))),
            }),
            fcpMs: Math.round(performance.getEntriesByName("first-contentful-paint")[0].startTime),
            coverRequests: cover.length,
            coverBytes: cover[0].encodedBodySize,
            coverLoadedMs: Math.round(cover[0].responseEnd),
            scripts: scripts.length,
          };
        }, legacy);
        if (legacy) assert(timing.fontCSSStart > 0 && timing.fontCount > 0);
        assert.equal(timing.coverRequests, 1);
        assert(timing.coverBytes > 0);
        assert.equal(timing.largest, "pc-image");
        assert.equal(timing.scripts > 0, interactive);
        assert.equal(timing.menuEffectMs !== null, interactive);
        if (interactive) {
          await page.locator(".fo-toggle").tap();
          await page.locator("nav.fo-open").waitFor();
          await page.keyboard.press("Escape");
          await page.locator("nav.fo-open").waitFor({ state: "detached" });
        }
        assert.deepEqual(errors, []);
        const row = { run: i + 1, name, ...timing, menuTested: interactive };
        results.push(row);
        console.log(name, row.run, "FCP", row.fcpMs, "LCP", row.lcpMs, "navigation effect", row.menuEffectMs);
      } finally {
        await page.context().close();
      }
    }
  }
} finally {
  await browser.close();
}
const covers = new Set(results.filter((r) => r.name !== "many").map((r) => r.coverBytes));
assert.equal(covers.size, 1, "Expected the same representative image");
const data = { browser: browser.version(), network, cpuRate, viewport, deviceScaleFactor, stages, results };
const file = legacy ? "legacy-throttled.json" : pair ? "showcase-release-pair.json" : "throttled.json";
await writeFile(root + file, JSON.stringify(data, null, 2) + "\n");
