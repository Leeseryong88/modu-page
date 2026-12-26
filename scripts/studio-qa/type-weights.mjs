import assert from "node:assert/strict";
import sharp from "sharp";
import { browser, engine, pageFor, screen } from "./session.mjs";
import { record } from "./actions.mjs";

// Computed weights can differ even when the platform paints the same thin
// outline. Compare the actual glyphs in a fixed-size, opaque local test row.
const before = process.argv.includes("before");
const label = before ? "before" : "after";
const p = await pageFor(390, 844);
try {
  assert.equal(process.env.MODU_UX_QA, "1");
  await p.goto("/");
  await p.locator(".mp-intro").waitFor();
  await screen(p, "weight-" + label + "-" + engine);
  const body = await p.evaluate(() => getComputedStyle(document.body).fontFamily);
  const probe = await p.evaluateHandle(() => {
    const test = document.createElement("span");
    test.style.cssText = "display:block;position:fixed;left:0;top:0;width:350px;height:60px;line-height:60px;" +
      "z-index:2147483647;white-space:nowrap;background:white;color:black;font-size:27px;letter-spacing:0";
    test.textContent = "내 홈페이지 만들기";
    document.body.append(test);
    return test;
  });
  const samples = [];
  for (const weight of [400, 700]) {
    await probe.evaluate(async (el, weight) => {
      el.style.fontWeight = String(weight);
      el.getBoundingClientRect();
      await document.fonts.ready;
    }, weight);
    const shot = await probe.asElement().screenshot({ animations: "disabled" });
    const pixels = await sharp(shot).greyscale().raw().toBuffer();
    const ink = pixels.reduce((sum, v) => sum + (255 - v), 0);
    samples.push({ weight, ink });
  }
  await probe.evaluate((el) => el.remove());
  const ratio = +(samples[1].ink / samples[0].ink).toFixed(3);
  assert(samples[0].ink > 0);
  if (!before) assert(ratio > 1.1, "Heading and body outlines are too similar: " + ratio);
  await record("weight-" + label + "-" + engine, { engine, body, samples, ratio });
} finally {
  await browser.close();
}
