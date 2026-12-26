import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { browser, pageFor, screen, errors } from "./session.mjs";
import { button, widths } from "./actions.mjs";
const path = pathToFileURL("docs/modu-ux/index.html");
const groups = ["prior", "guided", "plain", "many", "old", "compat"];
const trials = {};
for (const group of groups) {
  const { results } = JSON.parse(await readFile(new URL("qa/ux-" + group + "-performance.json", path), "utf8"));
  trials[group] = results;
}
const p = await pageFor();
const loaded = new Set();
try {
  await p.route(/^https?:/, (route) => route.abort());
  await p.goto(path.href);
  const decode = async (scope = p) => {
    const files = await scope.locator("img:visible").evaluateAll(async (imgs) => {
      await Promise.all(imgs.map((img) => img.decode()));
      return imgs.map((img) => img.src);
    });
    for (const url of files) {
      assert(url.startsWith(new URL("screens/", path).href));
      loaded.add(url);
    }
  };
  const fit = async () => {
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  };
  for (const width of widths) {
    await p.setViewportSize({ width, height: width < 600 ? 800 : 900 });
    await p.evaluate(() => scrollTo(0, 0));
    await decode();
    await fit();
    if (width === 390 || width === 1440) await screen(p, "_ux-gallery-" + width);
    for (const group of ["choices", "themes"]) {
      const controls = p.locator("#" + group + " button");
      assert.equal(await controls.count(), 4);
      for (let i = 3; i >= 0; i--) {
        await controls.nth(i).click();
        assert.equal(await controls.nth(i).getAttribute("aria-pressed"), "true");
        await decode();
        await fit();
      }
    }
    for (const [device, label] of [["desktop", "PC"], ["mobile", "모바일"]]) {
      await button(p.locator("#device"), label).click();
      const metric = p.locator("#metric");
      for (const key of ["FCP", "score", "CLS", "TBT", "bytes", "JS", "LCP"]) {
        await metric.selectOption(key);
        const shown = await p.locator("#speed-chart .speed-row").evaluateAll((rows) =>
          rows.map((r) => [r.dataset.stage, Number(r.querySelector("b").dataset.value)]),
        );
        assert.equal(shown.length, groups.length);
        for (const [index, [name, value]] of shown.entries()) {
          assert.equal(name, groups[index]);
          const entries = trials[name].filter((r) => r.device === device);
          const values = entries.map((r) => r[key]).sort((a, b) => a - b);
          assert.equal(value, values[1], name + " " + key);
        }
        await fit();
      }
    }
    if (width === 390 || width === 1440) {
      await p.locator("#measurements").evaluate((el) => el.scrollIntoView());
      await screen(p, "_ux-benchmark-" + width);
    }
    const opener = p.locator("#pair .photo").last();
    await opener.click();
    const box = p.locator("dialog[open]");
    await box.waitFor();
    await decode(box);
    await button(box, "원본 크기").click();
    await button(box, "화면 맞춤").click();
    await p.keyboard.press("Escape");
    assert(!(await box.count()));
    assert(await opener.evaluate((el) => document.activeElement === el));
  }
  assert.equal(loaded.size, 20);
  assert.deepEqual(errors, []);
  console.log("Local gallery verified", widths.length, "widths", loaded.size, "images, 7 performance metrics across 2 devices");
} finally {
  await browser.close();
}
