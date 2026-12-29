// Run against the production build configured for the local Firebase emulators.
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { begin, cleanup, closeQA, contextAt, identity, out, sizes } from "./editor-fixtures.mjs";
import { assertLayout, go, saved } from "./editor-actions.mjs";

const require = createRequire(import.meta.url);
const report = [];
async function check(p, label) {
  const width = p.viewportSize().width;
  await p.evaluate(() => document.fonts.ready);
  await assertLayout(p, label);
  if (!(await p.evaluate(() => !!window.axe)))
    await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const issues = await p.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      resultTypes: ["violations"],
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({ target: n.target, description: n.failureSummary })),
    }));
  });
  console.log(width, label, issues.map((i) => i.id + " " + i.nodes.length).join(", ") || "pass");
  report.push({ width, label, issues });
  if (issues.length) process.exitCode = 1;
}

async function test(p, user) {
  await p.goto("/examples");
  await p.locator(".gx-industry").waitFor();
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await check(p, "gallery");
  }
  const site = await begin(p, { kind: "example", slug: "cafe" }, user);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await go(p, "overview");
    await check(p, "overview");
    await p.locator(".go-zoom button").nth(1).click();
    await p.locator('.go-board[data-labels="true"]').first().waitFor();
    await check(p, "scale");
    await go(p, "menu");
    await p.locator(".gm-mode button").last().click();
    await p.locator(".gm-name [aria-expanded]").first().click();
    await check(p, "menu");
    await p.locator(".gm-mode button").first().click();
    await go(p, "hero");
    await check(p, "hero");
    await p.locator('.sidebar-body [data-field="hero"]').click();
    await p.locator(".library-upload").waitFor();
    await check(p, "photos");
    await p.locator(".gs-bottom .gs-next").click();
    for (const id of ["services", "projects", "contact", "review"]) {
      await go(p, id);
      await check(p, id);
    }
    await p.locator(".work-bar .button").click();
    await p.locator(".studio[data-full-preview]").waitFor();
    await p
      .getByRole("button", {
        name: (width < 600 ? "모바일" : width === 768 ? "태블릿" : "데스크톱") + " 화면",
        exact: true,
      })
      .click();
    await check(p, "preview");
    await p.locator(".work-bar .button").click();
    await saved(p, site.ownerId);
  }
}
try {
  const user = identity();
  const ctx = await contextAt([1440, 900]);
  try {
    await test(await ctx.newPage(), user);
  } finally {
    await ctx.close();
    await cleanup(user);
    await writeFile(out + "/accessibility.json", JSON.stringify(report, null, 2));
  }
} finally {
  await closeQA();
}
