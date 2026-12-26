import assert from "node:assert/strict";
import { browser, pageFor, errors } from "./session.mjs";
import { waitVisiblePhotos } from "./actions.mjs";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const output = ".local/modu-qa/showcase";
const reports = [];
await mkdir(output, { recursive: true });

async function check(p, name) {
  await waitVisiblePhotos(p);
  if (!(await p.evaluate(() => Boolean(window.axe))))
    await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const issues = await p.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
      resultTypes: ["violations"],
    });
    return violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      total: v.nodes.length,
      examples: v.nodes.slice(0, 6).map((n) => [n.target, n.failureSummary]),
    }));
  });
  const width = p.viewportSize().width;
  console.log(width, name, issues.map((i) => i.id + "(" + i.total + ")").join(" "));
  reports.push({ name, width, issues });
}
try {
  const vertical = ["chef", "diver", "director", "trainer", "cafe", "florist", "photographer", "interior"];
  for (const w of [390, 1440]) {
    const p = await pageFor(w, w === 390 ? 844 : 900);
    await p.goto("/");
    await p.locator(".mp-intro").waitFor();
    await check(p, "home");
    if (w === 390)
      for (let i = 1; i < vertical.length; i++) {
        await p.locator(".mp-designs button").nth(i).click();
        await check(p, "home-" + vertical[i]);
      }
    await p.goto("/examples");
    const trigger = p.locator('[data-example="interior"] .gx-cover');
    await trigger.waitFor();
    await check(p, "gallery");
    await trigger.click();
    const dialog = p.locator(".site-example-dialog");
    await dialog.locator(".fo-page").waitFor();
    await check(p, "viewer");
    await dialog.locator(".fo-frame").first().click();
    await p.locator(".lightbox").waitFor();
    await check(p, "before-after");
    await p.keyboard.press("Escape");
    await p.locator(".lightbox").waitFor({ state: "detached" });
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert(await trigger.evaluate((el) => document.activeElement === el));
    for (const slug of vertical) {
      await p.goto("/examples/" + slug);
      await p.locator(".fo-page").waitFor();
      await check(p, slug);
    }
    await p.close();
  }
  assert.deepEqual(errors, []);
  assert.equal(reports.filter((r) => r.issues.length).length, 0);
} finally {
  await writeFile(output + "/accessibility.json", JSON.stringify({ reports, errors }, null, 2));
  await browser.close();
}
