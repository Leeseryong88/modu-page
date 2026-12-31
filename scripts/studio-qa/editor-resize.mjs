// Also check both sides of the editor's responsive breakpoints. All
// measurements use the same draft as its name, menu and step change.
import assert from "node:assert/strict";
import { begin, catalog, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { capture, field, go, monitorServerErrors, saved, openMap, closeMap } from "./editor-actions.mjs";
import { layoutIssues } from "./editor-layout.mjs";

const widths = [
  320, 344, 359, 360, 375, 390, 412, 430, 470, 471, 480, 539, 540, 600, 699, 700, 701, 744, 768, 820, 899,
  900, 901, 960, 1023, 1024, 1149, 1150, 1180, 1280, 1366, 1440, 1920,
];
const context = await contextAt([390, 844]);
const p = await context.newPage();
const label = process.env.QA_RUN || "resize";
assert.match(label, /^[a-z0-9-]{1,40}$/);
const user = identity();
let count = 0;
const failures = new Set();
const errors = [];
monitorServerErrors(context, errors);
p.on("pageerror", (e) => errors.push(e.name));
try {
  const model = await begin(p, { kind: "example", slug: "diver" }, user);
  const sizes = p.locator(".work-size");
  const canvas = p.locator(".work-canvas");
  const previewButton = p.locator(".work-bar .button");
  async function checkPhoneEditor() {
    await p.locator(".studio[data-free] .work-canvas.desktop").waitFor();
    assert.equal(await sizes.count(), 0);
    const dimensions = await canvas.evaluate((frame) => {
      const site = frame.querySelector(":scope > .business-site");
      return {
        width: site.offsetWidth,
        visible: site.getBoundingClientRect().width,
        available: frame.clientWidth,
      };
    });
    assert.equal(dimensions.width, 1280);
    assert.ok(Math.abs(dimensions.visible - dimensions.available) <= 1);
  }
  await checkPhoneEditor();
  await previewButton.click();
  await p.locator(".work-canvas.mobile[data-native-preview]").waitFor();
  await sizes.getByRole("button", { name: "태블릿 화면" }).click();
  await previewButton.click();
  await checkPhoneEditor();
  await p.setViewportSize({ width: 844, height: 390 });
  await p.locator(".work-canvas").evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await checkPhoneEditor();
  await p.setViewportSize({ width: 390, height: 844 });
  for (const stage of catalog.editorSteps(model.draft)) {
    if (stage === "overview") continue;
    await go(p, stage);
    if (stage === "menu") {
      await field(p, "name", "해녀와 함께하는 제주 프리다이빙 교육센터");
      await field(p, "menu.services", "처음 시작하는 강습");
      await field(p, "menu.projects", "수중 촬영 여행기");
    }
    for (const width of widths) {
      const height = width < 375 ? 568 : width < 700 ? 740 : width < 1024 ? 900 : width < 1400 ? 720 : 900;
      await p.setViewportSize({ width, height });
      await p.waitForFunction((w) => window.innerWidth === w, width);
      await p.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
          ),
      );
      const issues = await p.evaluate(layoutIssues);
      if (width < 1024) {
        const label = p.locator(".work-bar .gs-jump strong");
        if (!(await label.isVisible()) || (await label.innerText()) !== "편집구역 선택")
          issues.push("missing section picker label");
        const picker = await p.locator(".work-bar .gs-jump").boundingBox();
        const preview = await p.locator(".work-bar .button").boundingBox();
        if (!picker || !preview || picker.x + picker.width > preview.x ||
            preview.x - picker.x - picker.width > 14 || Math.abs(picker.y - preview.y) > 2)
          issues.push("section picker must sit immediately left of preview");
      }
      if (stage === "hero") {
        const map = await openMap(p);
        issues.push(...(await p.evaluate(layoutIssues)));
        const hitTargets = await map.evaluate((board) => {
          const menu = board.querySelector('[data-step="menu"]');
          const cover = board.querySelector('[data-step="hero"]');
          const a = menu.getBoundingClientRect(),
            b = cover.getBoundingClientRect();
          const hit = (box) =>
            document.elementFromPoint(box.left + 8, box.top + box.height / 2)?.closest("[data-step]");
          return a.height >= 39.9 && a.bottom <= b.top + 0.1 && hit(a) === menu && hit(b) === cover;
        });
        if (!hitTargets) issues.push("menu or cover hit test");
        await closeMap(p);
      }
      count++;
      if (issues.length) {
        const key = stage + "/" + issues.join();
        if (!failures.has(key) && failures.size < 8) await capture(p, label + "-" + stage + "-" + width);
        failures.add(key);
        console.error("clip", stage, width, issues.join(", "));
      }
    }
    await saved(p, model.ownerId, stage);
    console.log("checked", stage, widths.length);
  }
  await p.waitForLoadState("networkidle");
  assert.deepEqual(errors, []);
  assert.equal(failures.size, 0);
  console.log("PASS", count, "responsive layouts");
} catch (e) {
  process.exitCode = 1;
  console.error(
    "FAIL resize",
    e.name,
    e.message.split("\n")[0].slice(0, 130),
    e.stack
      .split("\n")
      .filter((l) => l.includes("editor-resize"))
      .map((s) => s.split("mjs:")[1]?.split(")")[0]),
  );
  await capture(p, label + "-failure").catch(() => {});
} finally {
  await context.close();
  try {
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
