// Playwright touch input, plus a deterministic visualViewport resize to
// represent the space occupied by a software keyboard in a headless browser.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { capture, go, saved, step, upload, closeMap } from "./editor-actions.mjs";

async function keyboard(p, height) {
  await p.evaluate(async (height) => {
    const view = window.visualViewport;
    if (height) Object.defineProperty(view, "height", { value: height, configurable: true });
    else delete view.height;
    view.dispatchEvent(new Event("resize"));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, height);
}

async function verifyPosition(input) {
  const geometry = await input.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const bounds = el
      .closest(".sidebar-body,.work-canvas,.strip-editor,.publication-dialog")
      .getBoundingClientRect();
    const view = visualViewport;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      focus: document.activeElement === el,
      shown: el === hit || el.contains(hit),
      clipped: box.top < Math.max(0, bounds.top) - 2 || box.bottom > Math.min(bounds.bottom, view.height) + 2,
      top: box.top,
      bottom: box.bottom,
      screen: view.height,
      container: [bounds.top, bounds.bottom],
    };
  });
  assert.ok(
    geometry.focus && geometry.shown && !geometry.clipped,
    "input position " + JSON.stringify(geometry),
  );
}
async function run(p, user, [width, height]) {
  const { ownerId, draft } = await begin(p, { kind: "example", slug: "diver" }, user);
  const work = p.locator(".work-canvas");
  await p.locator(".gs-jump").tap();
  await p.locator('.studio-map-dialog [data-step="menu"]').tap();
  await step(p, "menu");
  const title = p.locator('.gm-form [data-field="name"]');
  const viewport = Math.floor(height * 0.55);
  await title.tap();
  await keyboard(p, viewport);
  await verifyPosition(title);
  await title.fill("함께하는 바다 " + width);
  await keyboard(p, 0);
  await title.blur();
  await p.locator(".gs-jump").tap();
  await p.locator('.studio-map-dialog [data-step="hero"]').tap();
  await step(p, "hero");
  const photo = await upload(p, work.locator(".slide-change-photo"), width, { touch: true });
  const target = work.locator('[data-path="heroTitle"]');
  await target.tap();
  const inline = work.locator(".canvas-writing textarea");
  await inline.waitFor();
  await keyboard(p, viewport);
  await verifyPosition(inline);
  await p.keyboard.insertText("바다에서의 하루");
  await inline.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.equal(await inline.inputValue(), "바다에서의 하루");
  await inline.press("Enter");
  await keyboard(p, 0);
  assert.equal(await target.textContent(), "바다에서의 하루");
  await go(p, "menu");
  const header = work.locator(".fo-header");
  if (await header.locator(".fo-toggle").isVisible()) {
    await header.locator(".fo-toggle").tap();
    const panel = header.locator("nav.fo-open");
    await panel.waitFor();
    assert.ok(
      await panel.evaluate((el) => {
        const menu = el.getBoundingClientRect();
        const area = el.closest(".work-canvas").getBoundingClientRect();
        return menu.top >= area.top - 1 && menu.bottom <= area.bottom + 1;
      }),
      "open menu should fit inside the actual canvas",
    );
  }
  await header.locator('[data-menu="contact"]').tap();
  await step(p, "menu");
  const menu = p.locator('[data-menu-input="contact"]');
  await p.waitForFunction(() => document.activeElement?.dataset.menuInput === "contact");
  await keyboard(p, viewport);
  await verifyPosition(menu);
  await menu.fill("상담하기");
  await keyboard(p, 0);
  await menu.press("Enter");
  await closeMap(p);
  await go(p, "contact");
  const info = p.locator('.sidebar-body [data-field="businessInfo"]');
  await info.tap();
  await keyboard(p, viewport);
  await info.fill("수중 수업 담당 팀");
  await verifyPosition(info);
  await keyboard(p, 0);
  await info.blur();
  await go(p, "review");
  const dialog = p.locator(".publication-dialog");
  const slug = dialog.locator("#field-slug");
  await slug.tap();
  await keyboard(p, viewport);
  await verifyPosition(slug);
  await keyboard(p, 0);
  await slug.blur();
  await dialog.locator(":scope > .dialog-close").tap();
  await step(p, "contact");
  await p.locator(".studio-publish").tap();
  await step(p, "review");
  const doc = await saved(p, ownerId);
  assert.equal(doc.draft.hero.id, photo.id);
  assert.deepEqual(doc.draft.projects, draft.projects);
  assert.equal(doc.draft.heroTitle, "바다에서의 하루");
  assert.equal(doc.draft.navigation.names.contact, "상담하기");
  assert.equal(doc.draft.businessInfo, "수중 수업 담당 팀");
  assert.deepEqual(doc.draft.schedule, draft.schedule);
  await p.reload();
  await step(p, "review");
}
try {
  for (const size of sizes.filter(([width]) => width <= 768)) {
    const ctx = await contextAt(size);
    const p = await ctx.newPage();
    const user = identity();
    try {
      await run(p, user, size);
      console.log("PASS", size[0]);
    } catch (e) {
      process.exitCode = 1;
      console.log(
        "FAIL",
        size[0],
        e.message.slice(0, 440),
        e.stack
          ?.split("\n")
          .filter((s) => s.includes("studio-qa/"))
          .slice(0, 3),
      );
      await capture(p, "keyboard-" + size[0]).catch(() => {});
    } finally {
      await ctx.close();
      await cleanup(user);
    }
  }
} finally {
  await closeQA();
}
