// Check both sides of the toolbar breakpoints as well as rotated phones.
// A completely covered canvas is unusable even if the page has no overflow.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { capture, field, go, saved } from "./editor-actions.mjs";
import { layoutIssues } from "./editor-layout.mjs";

const widths = [
  320, 344, 359, 360, 375, 379, 380, 390, 412, 430, 470, 471, 480, 539, 540, 600, 699, 700, 701, 744, 768,
  820, 899, 900, 901, 960, 961, 1023, 1024, 1149, 1150, 1180, 1260, 1261, 1280, 1366, 1440, 1920,
];
const rotated = [
  [540, 320],
  [568, 320],
  [640, 360],
  [667, 375],
  [740, 360],
  [812, 375],
  [844, 390],
  [896, 414],
];
const sizes = [
  ...widths.map((w) => [w, w < 375 ? 568 : w < 700 ? 740 : w < 1024 ? 900 : w < 1400 ? 720 : 900]),
  ...rotated,
];
const context = await contextAt([320, 568]);
const p = await context.newPage();
const user = identity();
const failures = new Set(),
  errors = [];
const ribbon = p.locator(".insert-ribbon");
const tool = (name) => ribbon.getByRole("button", { name, exact: true });
p.on("pageerror", (e) => errors.push(e.name));
const run = process.env.QA_RUN || "resize";
assert.match(run, /^[a-z0-9-]{1,40}$/);
let checked = 0;
async function inspect(stage) {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))),
        ),
    );
    const failuresHere = await p.evaluate(layoutIssues);
    const metrics = await p.evaluate(() => {
      const reg = (el) => el.getBoundingClientRect();
      const rect = (s) => reg(document.querySelector(s));
      const canvas = rect(".work-canvas");
      const tools = document.querySelector(".sidebar-body")?.getBoundingClientRect();
      const items = [
        ...document.querySelectorAll(
          ".assembly-header button,.assembly-header .brand,.assembly-header .studio-exit,.insert-ribbon button,.insert-ribbon span,.work-bar button,.sidebar-tabs button,.library-grid,.object-tools,.library-upload",
        ),
      ];
      const issues = [];
      items.forEach((el, i) => {
        const r = reg(el);
        if (!r.width || !r.height) return;
        const label = el.classList[0] || el.getAttribute("aria-label") || el.tagName;
        if (el.scrollWidth > el.clientWidth + 2) issues.push(label + " overflow");
        if (r.right > innerWidth + 1 || r.left < -1) issues.push(label + " outside");
        if (!el.closest(".assembly-header,.insert-ribbon,.work-bar")) return;
        for (const sibling of items.slice(i + 1)) {
          if (
            sibling.contains(el) ||
            el.contains(sibling) ||
            !sibling.closest(".assembly-header,.insert-ribbon,.work-bar")
          )
            continue;
          const b = reg(sibling);
          if (
            Math.min(r.right, b.right) > Math.max(r.left, b.left) + 1 &&
            Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top) + 1
          )
            issues.push(label + " overlap");
        }
      });
      const selection = document.querySelector(".free-frame[data-active=true]")?.getBoundingClientRect();
      if (tools && tools.height < 100) issues.push("inspector too small");
      if (tools && selection) {
        const y = selection.top + selection.height / 2;
        const top = document.querySelector(".work-canvas .fo-header")?.getBoundingClientRect().bottom;
        if (y <= Math.max(top ?? 0, canvas.top) || y >= canvas.bottom) issues.push("selection obscured");
      }
      const photo = document.querySelector(".shelf-options ~ .library-grid button")?.getBoundingClientRect();
      if (photo && tools && Math.min(photo.bottom, tools.bottom) - Math.max(photo.top, tools.top) < 44)
        issues.push("first photo obscured");
      if (canvas.height < (innerHeight < 500 ? 115 : 65)) issues.push("canvas too small");
      return { issues, canvas: Math.round(canvas.height), tools: tools && Math.round(tools.height) };
    });
    if (width === 568 && height === 320) await capture(p, "landscape-" + stage + "-" + width);
    failuresHere.push(...metrics.issues);
    if (failuresHere.length) {
      const unique = stage + " " + failuresHere.join(", ");
      if (!failures.has(unique) && failures.size < 10) await capture(p, run + "-" + stage + "-" + width);
      failures.add(unique);
      console.error("clip", stage, width, height, failuresHere.join(", "), metrics.canvas, metrics.tools);
    }
    checked++;
    if (width === 1920 || width === 896) console.log(stage, checked, "checks", failures.size, "issues");
  }
}
try {
  const orig = await begin(p, { kind: "example", slug: "cafe" }, user);
  await go(p, "menu");
  await field(p, "name", "관악산 자락의 작은 로스터리와 차를 마시는 곳");
  await go(p, "hero");
  await p.locator(".assembly-header .gs-toggle").click();
  await tool("사진 넣기").click();
  await p.locator(".library-grid button").first().waitFor();
  await inspect("library");
  await p.locator(".library-grid button").first().click();
  await tool("완료").click();
  await ribbon.locator(".pick-objects").waitFor();
  await inspect("ribbon");
  await tool("글상자").click();
  const edit = p.locator(".work-canvas .free-frame textarea");
  await edit.fill("오늘의 커피를 소개합니다");
  await edit.press("Control+Enter");
  await tool("글자 서식").click();
  await inspect("format");
  assert.equal((await saved(p, orig.ownerId)).draft.objects.length, 2);
  assert.deepEqual(errors, []);
  assert.equal(failures.size, 0);
  console.log("PASS free resize", checked, "screens");
} finally {
  await context.close();
  await cleanup(user);
  await closeQA();
}
