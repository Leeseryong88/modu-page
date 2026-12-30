// A scrollbar may change the scale of the page that made it appear.
// Reproduce with a real scroll gutter. A single screenshot misses the loop.
import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { addSlide, capture, go, monitorServerErrors, saved, step } from "./editor-actions.mjs";
import { layoutIssues } from "./editor-layout.mjs";

const context = await contextAt([1650, 985]);
const p = await context.newPage();
const user = identity();
const errors = [];
monitorServerErrors(context, errors);
p.on("pageerror", (e) => errors.push(e.name));
await p.addInitScript(() => {
  window.resizeWarnings = 0;
  window.addEventListener("error", (e) => {
    if (e.message?.includes("ResizeObserver loop")) window.resizeWarnings++;
  });
});
const canvas = p.locator(".work-canvas");
const calendar = canvas.locator(".month-grid");
const report = [];
const frames = 24;
async function observe(label, size) {
  if (size) await p.setViewportSize({ width: size[0], height: size[1] });
  const observation = await p.evaluate(async (n) => {
    const frame = document.querySelector(".work-canvas");
    const site = frame.querySelector(":scope > .business-site");
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
    await document.fonts.ready;
    await Promise.all(
      [...site.querySelectorAll("img")]
        .filter((i) => i.loading !== "lazy")
        .map((i) => i.decode().catch(() => {})),
    );
    for (let i = 0; i < 5; i++) await next();
    const start = window.resizeWarnings,
      sequence = new Set();
    let overflow = 0;
    for (let i = 0; i < n; i++) {
      await next();
      const rect = site.getBoundingClientRect();
      const cal = site.querySelector(".month-grid")?.getBoundingClientRect();
      const map = document.querySelector(".strip-viewport");
      const dimensions = [
        frame.clientWidth,
        frame.clientHeight,
        frame.scrollWidth,
        frame.scrollHeight,
        rect.width,
        rect.height,
        getComputedStyle(site).zoom,
        cal?.width,
        cal?.height,
        map?.clientWidth,
      ];
      sequence.add(dimensions.join(","));
      overflow = Math.max(
        overflow,
        frame.scrollWidth - frame.clientWidth,
        document.documentElement.scrollWidth - innerWidth,
      );
    }
    return {
      size: [innerWidth, innerHeight],
      states: [...sequence],
      overflow,
      warnings: window.resizeWarnings - start,
      gutter: frame.offsetWidth - frame.clientWidth,
      canScroll: frame.scrollHeight > frame.clientHeight,
    };
  }, frames);
  const issues = await p.evaluate(layoutIssues);
  report.push({ ...observation, label, issues });
  if (observation.states.length !== 1 || observation.warnings || observation.overflow > 1 || issues.length) {
    console.log(
      "UNSTABLE",
      label,
      ...observation.size,
      observation.states.slice(0, 2),
      observation.warnings,
      issues.slice(0, 2),
    );
  }
  return observation;
}
try {
  const first = await begin(p, { kind: "example", slug: "chef" }, user);
  await step(p, "hero");
  await addSlide(p, "career", "schedule");
  await calendar.waitFor();
  const before = await saved(p, first.ownerId, "schedule");
  // The crossover depends on platform, font metrics, grid rows and browser zoom.
  // These are measured classic-scrollbar transition sizes and the reported device aspect ratio.
  const cases = [
    [1650, 985],
    [1670, 990],
    [1680, 990],
    [1640, 985],
    [1536, 970],
    [1440, 955],
    [1920, 1054],
    [2048, 1082],
    [1366, 941],
    [1280, 911],
    [1650, 910],
    [1833, 1011],
    [2048, 1129],
    [2276, 1254],
    [1024, 768],
    [900, 620],
    [768, 1024],
    [430, 932],
    [390, 844],
    [375, 812],
    [320, 640],
  ];
  for (const size of cases) {
    await observe("schedule", size);
    if (size[0] === 1650 && size[1] === 985) await capture(p, "stable-calendar-1650");
  }
  // There must be room to scroll when content genuinely exceeds the canvas.
  const tall = await observe("tall", [1650, 1200]);
  const short = await observe("short", [1650, 670]);
  assert.equal(tall.canScroll, false, "calendar fits tall view");
  assert.equal(short.gutter, tall.gutter, "overflow must not change the space available for zoom");
  assert.ok(short.canScroll, "calendar overflows short view");
  await canvas.evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "instant" }));
  await canvas.locator(".slide-add-item").scrollIntoViewIfNeeded();
  assert.ok(await canvas.evaluate((el) => el.scrollTop > 0));
  await observe("bottom");
  await canvas.getByRole("button", { name: "다음 달", exact: true }).click();
  await observe("month change", [1650, 985]);
  await canvas.getByRole("button", { name: "이전 달", exact: true }).click();
  await calendar.locator("button:enabled").nth(8).click();
  await p.locator(".event-dialog").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".event-dialog").waitFor({ state: "detached" });
  for (const name of ["태블릿", "모바일", "데스크톱"]) {
    await p
      .locator(".work-size")
      .getByRole("button", { name: name + " 화면", exact: true })
      .click();
    await observe(name);
  }
  await p.locator(".work-bar .button").click();
  await p.locator(".studio[data-full-preview]").waitFor();
  async function nativeSize(label) {
    await observe(label);
    const widths = await canvas.evaluate((frame) => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;left:-200px;top:0;width:100px;height:100px;overflow:scroll";
      document.body.append(probe);
      const gutter = probe.offsetWidth - probe.clientWidth;
      probe.remove();
      const root = frame.querySelector(":scope > .business-site");
      return {
        expected: window.innerWidth - gutter,
        actual: Math.round(root.getBoundingClientRect().width),
        scale: getComputedStyle(root).zoom,
      };
    });
    assert.equal(widths.actual, widths.expected, label + " keeps the same width as a visitor");
    assert.equal(widths.scale, "1", label + " does not shrink the native layout");
  }
  await nativeSize("preview desktop");
  await observe("desktop in tablet window", [768, 1024]);
  await p.getByRole("button", { name: "태블릿 화면", exact: true }).click();
  await nativeSize("preview tablet");
  await p.setViewportSize({ width: 320, height: 640 });
  await p.getByRole("button", { name: "모바일 화면", exact: true }).click();
  await nativeSize("preview narrow phone");
  // Even a single extra line in the demo notice pushes the visitor footer down.
  // Check a desktop browser with its classic scrollbar in a narrow window.
  const example = await context.newPage();
  try {
    await example.setViewportSize({ width: 320, height: 640 });
    // The signed-in example tab also refreshes its image session. Font
    // loading may finish before that POST, and closing early aborts it.
    const [session] = await Promise.all([
      example.waitForResponse(
        (response) => response.url() === base + "/api/session" && response.request().method() === "POST",
      ),
      example.goto("/examples/chef"),
    ]);
    assert.equal(session.status(), 200);
    assert.equal((await session.json()).agreed, true);
    await example.evaluate(() => document.fonts.ready);
    const height = (locator) => locator.locator(".inquiry-demo-label").evaluate((el) => el.clientHeight);
    assert.equal(await height(canvas), await height(example), "inquiry notices use the same space");
  } finally {
    await example.close();
  }
  await p.setViewportSize({ width: 1650, height: 985 });
  await p.getByRole("button", { name: "데스크톱 화면", exact: true }).click();
  await nativeSize("preview desktop after switch");
  await p.locator(".work-bar .button").click();
  await step(p, "schedule");
  await observe("return");
  assert.deepEqual((await saved(p, first.ownerId, "schedule")).draft, before.draft);
  // Clearing the optional heading also moves the scrollbar threshold.
  const title = p.getByPlaceholder("공개 일정", { exact: true });
  await title.fill("");
  await title.blur();
  await observe("empty heading", [1640, 908]);
  await observe("empty heading", [1822, 1008]);
  assert.equal((await saved(p, first.ownerId, "schedule")).draft.headings.scheduleTitle, "");
  await go(p, "hero", false);
  for (const size of [
    [1440, 635],
    [1366, 616],
    [1920, 798],
    [1280, 591],
    [1024, 487],
    [1536, 660],
    [1680, 695],
    [1150, 537],
    [980, 616],
    [820, 1384],
  ])
    await observe("hero", size);
  await p.waitForLoadState("networkidle");
  assert.deepEqual(errors, []);
  const bad = report.filter((r) => r.states.length !== 1 || r.warnings || r.overflow > 1 || r.issues.length);
  console.log(
    "Stability samples",
    report.length,
    "frames",
    report.length * frames,
    "gutter",
    Math.max(...report.map((r) => r.gutter)),
    "unstable",
    bad.length,
  );
  assert.equal(bad.length, 0, "oscillating or overflowing canvas");
  console.log("PASS editor scale, calendar, scroll, device and preview stability");
} finally {
  await context.close();
  await cleanup(user);
  await closeQA();
}
