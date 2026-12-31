// A single free workspace: actual pointer/touch placement, comparison modals,
// inline editing and recovery. Always backed by per-account local emulators.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes, compareSource } from "./editor-fixtures.mjs";
import {
  addSlide,
  assertLayout,
  capture,
  closeMap,
  dragSlide,
  go,
  inspector,
  labelTools,
  manage,
  openLayout,
  openMap,
  rename,
  saved,
  step,
} from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function inline(p, selector, value) {
  const target = p.locator(".work-canvas " + selector).first();
  if (p.viewportSize().width <= 768) await target.tap();
  else await target.click();
  const input = p.locator(".canvas-writing textarea");
  await input.fill(value);
  await p.locator(".write-done").click();
  assert.ok((await target.textContent()).includes(value), selector);
}

async function mapped(p) {
  const map = await openMap(p);
  const actual = await map.evaluate((node) => {
    const body = node.querySelector(".strip-body").getBoundingClientRect();
    return [...node.querySelectorAll(".strip-zone")].map((zone) => {
      const id = zone.dataset.region;
      const label = node.querySelector('[data-label="' + id + '"]').getBoundingClientRect();
      const image = zone.getBoundingClientRect();
      const path = node.querySelector('[data-link="' + id + '"] path');
      const start = path.getPointAtLength(0),
        end = path.getPointAtLength(path.getTotalLength());
      return {
        id,
        errors: [
          Math.abs(image.right - body.left - start.x),
          Math.abs(image.top + image.height / 2 - body.top - start.y),
          Math.abs(label.left - body.left - end.x),
          Math.abs(label.top + label.height / 2 - body.top - end.y),
        ].filter((d) => d > 2),
      };
    });
  });
  assert.deepEqual(
    actual.filter((x) => x.errors.length),
    [],
    "connector endpoints",
  );
  return actual.map((x) => x.id);
}

async function check(size) {
  const [width] = size;
  const context = await contextAt(size);
  const p = await context.newPage(),
    user = identity(),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.name + " " + e.message.slice(0, 100)));
  const canvas = p.locator(".work-canvas");
  const mobile = width < 1024;
  const comparison = p.locator(".slide-comparison");
  const take = async (stage) => {
    await assertLayout(p, stage + " " + width);
    if ([320, 390, 768, 1024, 1440].includes(width)) {
      await p.waitForFunction(
        () =>
          [...document.querySelectorAll(".work-canvas img,.go-sheet img,.comparison-stage img")]
            .filter((img) => {
              const r = img.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0;
            })
            .every((img) => img.complete && img.naturalWidth > 0),
        null,
        { timeout: 8000 },
      );
      await capture(p, "slides-" + stage + "-" + width);
    }
  };
  const ready = async () =>
    p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  let stage = "entry";
  try {
    const choice = { kind: "example", slug: "cafe" };
    const original = await begin(p, choice, user);
    await compareSource(original, choice);
    const uid = original.ownerId;
    await step(p, "hero");
    await take("hero");
    const map = await openMap(p);
    const order = await mapped(p);
    assert.deepEqual(order.slice(0, 2), ["menu", "hero"]);
    assert.deepEqual(await map.locator(".mode-slider,.gs-toggle,.gm-mode,.structure-panel").all(), []);
    assert.equal(await map.locator(".strip-add").count(), mobile ? 1 : 0);
    assert.equal(await canvas.locator(".slide-layout").count(), 0);
    assert.equal(await map.locator("[data-rename] .lucide-pencil").count(), await map.locator("[data-rename]").count());
    assert.equal(await map.locator(".strip-title[data-rename]").count(), 2);
    assert.equal(await map.locator(".strip-grip:not([data-rename])").count(), 0);
    for (const id of ["menu", "contact"]) {
      assert.equal(await map.locator('[data-layout-for="' + id + '"]').count(), 0);
    }
    for (const id of ["hero", "about", "services", "projects"]) {
      const row = map.locator('[data-label="' + id + '"]');
      assert.equal(await row.locator('[data-step] + [data-rename] + [data-layout-for="' + id + '"]').count(), 1);
    }
    await take("map");
    await map.locator('.strip-zone[data-region="about"]').click();
    await step(p, "about");
    stage = "inline";
    await inline(p, '[data-path="about"]', "창가에서 마시는 커피 " + width);
    await rename(p, "about", "우리 공간");
    const label = await labelTools(p, "hero");
    assert.equal(await label.locator("input").inputValue(), original.draft.heroTitle || original.draft.name);
    await rename(p, "hero", "정원에서 보내는 오후");
    await go(p, "hero", false);
    assert.equal(await canvas.locator("h1").textContent(), "정원에서 보내는 오후");
    assert.equal((await saved(p, uid, "hero")).draft.name, original.draft.name);
    await go(p, "menu");
    assert.equal(await canvas.locator("[data-menu=about]").textContent(), "우리 공간");
    assert.equal(await p.locator(".gm-mode,.reading-mode").count(), 0);
    await take("menu");
    stage = "drag";
    const strip = await openMap(p);
    const grip = (id) => strip.locator('[data-label="' + id + '"] .strip-grip');
    const [a, b] = order.slice(-2);
    await dragSlide(p, grip(a), grip(b), mobile);
    const moved = order.slice();
    moved.splice(-2, 2, b, a);
    await ready();
    assert.deepEqual(await mapped(p), moved);
    const nav = (await saved(p, uid)).draft.navigation;
    assert.equal(nav.mode, "scroll");
    assert.ok(nav.order.indexOf(a) > nav.order.indexOf(b));
    await grip(a).press("Alt+ArrowUp");
    await ready();
    assert.deepEqual(await mapped(p), order);
    if (!mobile) {
      const image = (id) => strip.locator('[data-region="' + id + '"]');
      await dragSlide(p, image(a), image(b), false);
      await ready();
      assert.deepEqual(await mapped(p), moved);
      await grip(a).press("Alt+ArrowUp");
      await ready();
      assert.deepEqual(await mapped(p), order);
    }
    stage = "placement";
    if (mobile) await strip.locator(".strip-add").click();
    await ready();
    const point = strip.locator('[data-region="hero"]');
    await point.scrollIntoViewIfNeeded();
    const rect = await point.boundingBox();
    const position = { x: rect.width / 2, y: rect.height - 1 };
    if (!mobile) {
      const boundary = strip.locator('.strip-boundary[data-after="hero"]');
      await p.mouse.move(rect.x + position.x, rect.y + rect.height / 2);
      assert.equal(await boundary.evaluate((el) => getComputedStyle(el).opacity), "0");
      await p.mouse.move(rect.x + position.x, rect.y + position.y);
      assert.equal(await boundary.evaluate((el) => getComputedStyle(el).opacity), "1");
      assert.equal(await strip.locator(".strip-boundary:hover").count(), 1);
    }
    await take("insert");
    if (mobile) await point.tap({ position });
    else await strip.locator('.strip-boundary[data-after="hero"] .strip-pin').click();
    const picker = p.locator(".slide-dialog");
    await picker.waitFor();
    await take("types");
    await picker.locator('[data-slide-type="faq"]').click();
    const faq = await canvas.locator(".fo-section-faq").getAttribute("data-part");
    await step(p, faq);
    await ready();
    assert.deepEqual(await mapped(p), [...order.slice(0, 2), faq, ...order.slice(2)]);
    await closeMap(p);
    await inspector(p);
    assert.equal(await p.locator(".slide-tabs button").count(), 1);
    assert.equal(
      await p
        .locator(
          ".sidebar-tabs .canvas-layout,.work-canvas .slide-layout,.sidebar-body [data-placement],.sidebar-body .gallery-tools",
        )
        .count(),
      0,
    );
    await take("faq");
    await canvas.locator(".slide-add-item").click();
    await p.locator(".canvas-writing textarea").fill("영업 시간은 언제인가요?");
    await p.locator(".write-done").click();
    await inline(p, '[data-path="faq.0.answer"]', "오전 9시부터 오후 7시까지입니다.");
    const block = (await saved(p, uid, faq)).draft.blocks.find((row) => row.id === faq);
    assert.deepEqual(block.data.faq, [
      { question: "영업 시간은 언제인가요?", answer: "오전 9시부터 오후 7시까지입니다." },
    ]);
    stage = "design";
    const heading = (await openMap(p)).locator(".strip-design");
    await heading.click();
    await comparison.waitFor();
    const before = await saved(p, uid);
    const preset = original.draft.layout.top === "bloom" ? "press" : "bloom";
    const option = comparison.locator('[data-preset="' + preset + '"]');
    await option.click();
    const version = (key) => comparison.locator('[data-version="' + key + '"] .business-site');
    assert.equal(
      await version("after").evaluate((e, id) => e.classList.contains("theme-" + id), preset),
      true,
    );
    assert.equal(
      await version("before").evaluate(
        (e, id) => e.classList.contains("theme-" + id),
        original.draft.layout.top,
      ),
      true,
    );
    assert.ok((await version("after").textContent()).includes("정원에서 보내는 오후"));
    await ready();
    await take("design");
    if (mobile) {
      await comparison.locator(".comparison-switch button").first().click();
      assert.ok(await version("before").isVisible());
      await comparison.locator(".comparison-switch button").last().click();
      assert.ok(await version("after").isVisible());
    }
    if (width === 1440 || width === 390) assert.deepEqual(await accessibilityIssues(p), [], "design dialog");
    await comparison.getByRole("button", { name: "취소", exact: true }).click();
    await step(p, faq);
    assert.deepEqual(await saved(p, uid), before, "cancel is read-only");
    await (await openMap(p)).locator(".strip-design").click();
    await option.click();
    await comparison.locator(".apply-appearance").click();
    await step(p, faq);
    const styled = await saved(p, uid, faq);
    assert.equal(styled.draft.layout.top, preset);
    for (const key of ["name", "hero", "about", "services", "blocks", "projects", "navigation"])
      assert.deepEqual(styled.draft[key], before.draft[key]);
    stage = "layout";
    // Start on a different slide. Cancel must preserve both the draft and editing position.
    const about = await saved(p, uid, faq);
    await openLayout(p, "about");
    await comparison.locator('[data-preset="right"]').click();
    assert.equal(await version("after").locator(".fo-story").getAttribute("data-layout"), "right");
    assert.notEqual(await version("before").locator(".fo-story").getAttribute("data-layout"), "right");
    assert.equal(await canvas.locator('[data-part="' + faq + '"]').count(), 1);
    assert.equal(await version("after").locator("[data-part]").count(), 1);
    await take("layout");
    await comparison.getByRole("button", { name: "취소", exact: true }).click();
    await step(p, faq);
    assert.deepEqual(await saved(p, uid, faq), about);
    await openLayout(p, "about");
    await comparison.locator('[data-preset="right"]').click();
    await comparison.locator(".apply-appearance").click();
    await step(p, "about");
    const applied = await saved(p, uid, "about");
    assert.deepEqual(applied.draft, { ...about.draft, aboutLayout: "right" });
    await p.locator('.work-history [aria-label="실행 취소"]').click();
    assert.deepEqual((await saved(p, uid)).draft, about.draft);
    await p.locator('.work-history [aria-label="다시 실행"]').click();
    assert.deepEqual((await saved(p, uid)).draft, applied.draft);
    stage = "new-slide";
    const extra = await addSlide(p, "about", "about");
    const picture = canvas.locator('[data-picture="about"]');
    await picture.click();
    await p.locator(".library-grid button").first().click();
    await picture.locator("img").waitFor();
    await inline(p, '[data-path="about"]', "책과 어울리는 커피");
    await take("new");
    await manage(p, "슬라이드 복제");
    const dup = await canvas.locator(".fo-section-about").getAttribute("data-part");
    assert.notEqual(dup, extra);
    await openLayout(p, dup);
    assert.equal(await version("after").locator("[data-part]").getAttribute("data-part"), dup);
    await comparison.locator(".dialog-close").click();
    await manage(p, "해당 영역 삭제하기");
    const deleted = (await openMap(p)).locator('[data-label="' + dup + '"]');
    assert.equal(await deleted.locator(".removed-settings").count(), 1);
    assert.equal(await deleted.locator(".strip-layout,[data-rename]").count(), 0);
    await go(p, extra, false);
    const done = await saved(p, uid, extra);
    await p.reload();
    await step(p, extra);
    assert.deepEqual((await saved(p, uid, extra)).draft, done.draft);
    await p.locator(".work-bar .button").click();
    assert.equal(await canvas.locator(".fo-page[data-tabs=true]").count(), 0);
    assert.ok((await canvas.locator("[data-part]").count()) >= order.length);
    assert.equal(await canvas.locator('[data-part="' + dup + '"]').count(), 0);
    await assertLayout(p, "entire page");
    assert.deepEqual(errors, []);
    console.log("PASS slides", width, "rename, drag, gap, inline, compare, apply, recover");
  } catch (e) {
    console.error(
      "FAIL slides",
      width,
      stage,
      e.message.slice(0, 480),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
      errors,
    );
    process.exitCode = 1;
    await capture(p, "slides-fail-" + width).catch(() => {});
  } finally {
    await context.close();
    await cleanup(user);
  }
}

const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
