// Run against the production build configured for the local Firebase emulators.
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { begin, cleanup, closeQA, contextAt, identity, out, sizes } from "./editor-fixtures.mjs";
import { assertLayout, go, saved, step } from "./editor-actions.mjs";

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

async function testFree(p, user) {
  const site = await begin(p, { kind: "example", slug: "cafe" }, user);
  await go(p, "hero");
  const hero = p.locator(".work-canvas [data-part=hero]");
  const ribbon = p.locator(".insert-ribbon");
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    if (width < 1024) {
      await p.locator(".gs-jump").click();
      await check(p, "map-drawer");
    }
    await p.locator(".mode-slider .gs-toggle").click();
    await ribbon.waitFor();
    if (width <= 900) await ribbon.getByRole("button", { name: "사진 넣기" }).click();
    const image = p.locator(".library-grid button").first();
    await image.waitFor();
    await check(p, "free-library");
    await image.click();
    const item = hero.locator(".free-frame");
    await item.waitFor();
    if (width <= 900) await ribbon.getByRole("button", { name: "사진 편집" }).click();
    await check(p, "free-photo");
    await ribbon.getByRole("button", { name: "삭제" }).click();
    await ribbon.getByRole("button", { name: "글상자" }).click();
    await item.locator("textarea").fill("매일 아침 커피를 내려요");
    await item.locator("textarea").press("Control+Enter");
    await ribbon.getByRole("button", { name: "글자 서식" }).click();
    await check(p, "free-text");
    await ribbon.getByRole("button", { name: "삭제" }).click();
    if (width < 1024) await p.locator(".gs-jump").click();
    await p.locator(".mode-slider .gs-toggle").click();
    await step(p, "hero");
    await saved(p, site.ownerId, "hero");
  }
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
    if (!process.argv.includes("--free")) await test(await ctx.newPage(), user);
    const another = identity();
    try {
      await testFree(await ctx.newPage(), another);
    } finally {
      await cleanup(another);
    }
  } finally {
    await ctx.close();
    await cleanup(user);
    await writeFile(
      out + (process.argv.includes("--free") ? "/access-free.json" : "/accessibility.json"),
      JSON.stringify(report, null, 2),
    );
  }
} finally {
  await closeQA();
}
