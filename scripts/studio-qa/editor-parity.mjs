// Compare an untouched visitor preview with the public example. Offset the
// two different app toolbars but retain the measured page and all its CSS.
import assert from "node:assert/strict";
import { appendFile } from "node:fs/promises";
import { begin, cases, catalog, cleanup, closeQA, contextAt, identity, out } from "./editor-fixtures.mjs";
import { assertLayout, capture } from "./editor-actions.mjs";
import { differences, geometry } from "./editor-geometry.mjs";
import { previewSizes } from "./editor-catalog.mjs";

const selected = process.argv.slice(2).map(Number);
const examples = selected.length ? selected : catalog.galleryExamples.map((_, i) => i);
const run = process.env.QA_RUN || "parity";
assert.match(run, /^[a-z0-9-]{1,40}$/);

async function interactions(page, content) {
  // Geometry elsewhere is measured with reduced motion. Here the real
  // scrolling animation and photo viewer are enabled in both pages.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const root = page.locator(".business-site");
  const frame = root.locator('[data-part="projects"] .fo-frame').first();
  await frame.hover();
  const motion = await root.evaluate((el) => {
    const test = el.querySelector(".fo-title, .fo-services article, .fo-works article");
    const style = getComputedStyle(test);
    const button = getComputedStyle(el.querySelector(".fo-frame"));
    return {
      setting: el.dataset.motion ?? "off",
      supported: CSS.supports("animation-timeline: view()"),
      animation: style.animationName,
      timeline: style.animationTimeline,
      range: [style.animationRangeStart, style.animationRangeEnd],
      transition: [button.transitionProperty, button.transitionDuration],
    };
  });
  assert.equal(motion.setting, content.subtleMotion ? "soft" : "off");
  if (motion.supported && content.subtleMotion) assert.equal(motion.animation, "fo-arrive");
  await frame.click();
  const dialog = page.locator(".lightbox");
  await dialog.waitFor();
  const heading = dialog.getByRole("heading");
  const first = (await heading.textContent()).trim();
  const current = content.projects.findIndex((p) => p.title === first);
  assert.ok(current >= 0);
  const next = content.projects[(current + 1) % content.projects.length].title;
  await dialog.getByRole("button", { name: "다음 사진" }).click();
  await heading.filter({ hasText: next }).waitFor();
  await page.keyboard.press("ArrowLeft");
  await heading.filter({ hasText: first }).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  return { motion, first, next };
}

async function check(index) {
  const user = identity(),
    choice = cases[index];
  assert.equal(choice.kind, "example");
  const context = await contextAt([1440, 900]);
  const p = await context.newPage();
  const visitor = await context.newPage();
  const results = [];
  let interaction;
  try {
    const site = await begin(p, choice, user);
    await p.locator(".work-bar .button").click();
    await visitor.goto("/examples/" + choice.slug, { waitUntil: "load" });
    for (const [label, width, height] of previewSizes) {
      await visitor.setViewportSize({ width, height });
      await p.setViewportSize({ width, height });
      await p.getByRole("button", { name: label + " 화면", exact: true }).click();
      await p.locator(".workspace-preview .business-site").waitFor();
      await visitor.evaluate(() => window.scrollTo(0, 0));
      await p.locator(".work-canvas").evaluate((el) => el.scrollTo(0, 0));
      const [a, b] = await Promise.all([geometry(visitor), geometry(p)]);
      const issues = differences(a, b);
      const row = { index, slug: choice.slug, width, count: a.length, issues };
      results.push(row);
      console.log(choice.slug, width, a.length, issues.length, JSON.stringify(issues.slice(0, 4)));
      if (issues.length || process.env.QA_SHOTS === "1") {
        await capture(visitor, run + "-" + choice.slug + "-" + width + "-source");
        await capture(p, run + "-" + choice.slug + "-" + width + "-preview");
      }
      await assertLayout(p, choice.slug + " preview");
      await assertLayout(visitor, choice.slug + " original");
    }
    const before = await interactions(visitor, site.draft);
    const after = await interactions(p, site.draft);
    assert.deepEqual(after, before);
    interaction = { pass: true, motion: after.motion.setting };
    console.log("PASS motion and gallery", choice.slug);
  } finally {
    await context.close();
    await cleanup(user);
    await appendFile(
      out + "/" + run + ".jsonl",
      JSON.stringify({ index, results, interaction, cleaned: true }) + "\n",
    );
  }
  return results.every((row) => row.issues.length === 0);
}
try {
  for (const index of examples) {
    try {
      if (!(await check(index))) process.exitCode = 1;
    } catch (e) {
      console.log(index, e.name, e.message.slice(0, 220));
      process.exitCode = 1;
    }
  }
} finally {
  await closeQA();
}
