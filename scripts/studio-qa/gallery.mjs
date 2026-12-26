import { browser, pageFor, screen, out, errors } from "./session.mjs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { access } from "node:fs/promises";
import assert from "node:assert/strict";

try {
  const p = await pageFor(1440, 960);
  await p.goto(pathToFileURL(resolve("docs/modu-studio", "gallery.html")).href);
  const ready = () =>
    p.evaluate(async () => {
      await Promise.all(Array.from(document.images, (i) => i.decode()));
      return document.documentElement.scrollWidth - innerWidth;
    });
  assert.equal(await ready(), 0);
  await screen(p, "gallery-preview");
  assert.equal(await p.locator("#stage option").count(), 11);
  assert.equal(await p.locator("#parity img").count(), 2);
  await p.locator("summary").click();
  const heights = await p.locator("#parity img").evaluateAll((images) => images.map((image) => image.height));
  assert(heights[0] > 0 && Math.abs(heights[0] / heights[1] - 1) < 0.05);
  const shots = new Set();
  for (let index = 0; index < 11; index++) {
    await p.selectOption("#stage", { index });
    assert.equal(await ready(), 0);
    const src = await p.locator("#compare img").evaluateAll((list) => list.map((img) => img.src));
    assert.equal(src.length, 2);
    for (const path of src) shots.add(path);
  }
  assert.equal(shots.size, 22);
  const buttons = p.locator("#themes button");
  assert.equal(await buttons.count(), 8);
  const designs = new Set();
  for (const full of [false, true]) {
    await p.locator("#full").setChecked(full);
    for (let i = 0; i < 8; i++) {
      await buttons.nth(i).click();
      assert.equal(await ready(), 0);
      assert((await p.locator("#themeName").innerText()).startsWith(await buttons.nth(i).innerText()));
      assert.equal(await p.locator("#themes button[aria-pressed=true]").count(), 1);
      for (const src of await p.locator("#showcase img").evaluateAll((list) => list.map((img) => img.src))) {
        assert.equal(src.endsWith("-full.jpg"), full);
        designs.add(src);
      }
    }
  }
  assert.equal(designs.size, 32);
  for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width, height: 900 });
    assert.equal(await ready(), 0, "Gallery overflow at " + width);
  }
  if (process.argv.includes("--final")) {
    await p.setViewportSize({ width: 1440, height: 980 });
    for (const device of ["desktop", "mobile"]) {
      await p.selectOption("#device", device);
      for (const metric of ["score", "FCP", "CLS", "JS", "bytes", "requests", "LCP"]) {
        await p.selectOption("#metric", metric);
        const values = await p.locator("#comparison b").allTextContents();
        assert.equal(values.length, 6);
        assert(values.every((s) => s.length > 0 && !s.includes("NaN")));
        if (metric === "JS") {
          assert.equal(values[2], "0.0 kB");
          assert.equal(values[4], "0.0 kB");
        }
      }
    }
    await p.setViewportSize({ width: 1200, height: 1080 });
    const chart = p.locator("#measurements");
    await chart.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const bounds = await chart.boundingBox();
    assert(bounds.y >= 0 && bounds.y + bounds.height <= 1080);
    await p.screenshot({
      clip: { x: 0, y: Math.floor(bounds.y), width: 1200, height: Math.ceil(bounds.height) },
      path: out + "/performance-chart.jpg",
      quality: 90,
      animations: "disabled",
    });
  }
  const destinations = await p.locator("a").evaluateAll((links) => links.map((a) => a.href));
  for (const link of destinations) {
    assert(link.startsWith("file:"));
    if (!link.endsWith("REPORT.md") || process.argv.includes("--final")) await access(fileURLToPath(link));
  }
  assert.deepEqual(errors, []);
  console.log("Gallery verified", shots.size, "comparison pictures,", designs.size, "design pictures, 8 widths");
} finally {
  await browser.close();
}
