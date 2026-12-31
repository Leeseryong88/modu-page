// Run against the production build configured for the local Firebase emulators.
import { accessibilityIssues } from "./editor-axe.mjs";
import { writeFile } from "node:fs/promises";
import { begin, cleanup, closeQA, contextAt, identity, out, sizes } from "./editor-fixtures.mjs";
import {
  assertLayout,
  go,
  saved,
  step,
  openLayout,
  openMap,
  closeMap,
  closeReview,
  labelTools,
} from "./editor-actions.mjs";

const report = [];
async function check(p, label) {
  const width = p.viewportSize().width;
  await p.evaluate(() => document.fonts.ready);
  await assertLayout(p, label);
  const issues = await accessibilityIssues(p);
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
    await closeMap(p);
    await ribbon.waitFor();
    await ribbon.getByRole("button", { name: "사진 넣기" }).click();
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

    await step(p, "hero");
    await saved(p, site.ownerId, "hero");
  }
}

async function test(p, user) {
  await p.goto("/examples");
  await p.locator(".gx-grid").waitFor();
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await check(p, "gallery");
  }
  const site = await begin(p, { kind: "example", slug: "cafe" }, user);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    const rail = await openMap(p);
    await check(p, "overview");
    if (width < 1024) await rail.locator(".strip-add").click();
    else await rail.locator('.strip-boundary[data-after="hero"]').hover();
    await check(p, "gaps");
    if (width < 1024) await rail.locator(".strip-add").click();
    await rail.locator(".strip-design").click();
    await p.locator(".slide-comparison").waitFor();
    await check(p, "design");
    await p.locator(".slide-comparison .dialog-close").click();
    await go(p, "menu");
    await check(p, "menu");
    const label = await labelTools(p, "services");
    await check(p, "label");
    await label.locator(".strip-done").click();
    await closeMap(p);
    await go(p, "hero");
    await check(p, "hero");
    await p.locator('.sidebar-body [data-field="hero"]').click();
    await p.locator(".library-upload").waitFor();
    await check(p, "photos");
    await go(p, "about", false);
    await openLayout(p, "about");
    await check(p, "layout");
    await p.locator(".slide-comparison .dialog-close").click();
    for (const id of ["services", "projects", "contact", "review"]) {
      await go(p, id);
      await check(p, id);
    }
    await closeReview(p);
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
    // Independent storage and auth sessions, including when the two
    // suites run in one invocation.
    const another = identity();
    const second = await contextAt([1440, 900]);
    try {
      await testFree(await second.newPage(), another);
    } finally {
      await second.close();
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
