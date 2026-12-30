// Canvas typing must retain the caret while the actual inspector fields follow it.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { assertLayout, capture, field as editField, go, inspector, saved, step } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size,
    phone = width <= 768,
    user = identity();
  const ctx = await contextAt(size),
    p = await ctx.newPage();
  const tap = (loc) => (phone ? loc.tap() : loc.click());
  const canvas = p.locator(".work-canvas"),
    right = p.locator(".editor-sidebar");
  const input = canvas.locator(".canvas-writing textarea");
  const field = (path) => right.locator('[data-field="' + path + '"]');
  const press = (path) => tap(canvas.locator('[data-path="' + path + '"]'));
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  async function verify(path) {
    const panel = right.locator('[data-linked-field="' + path + '"]');
    await panel.waitFor();
    assert.equal(await right.locator("[data-linked-field]").count(), 1);
    const result = await panel.evaluate((el) => {
      const container = el.closest(".sidebar-body"),
        header = container.querySelector(".sidebar-heading");
      const bounds = container.getBoundingClientRect(),
        rect = el.getBoundingClientRect();
      const top =
        header && getComputedStyle(header).position === "sticky"
          ? Math.max(bounds.top, header.getBoundingClientRect().bottom)
          : bounds.top;
      const style = getComputedStyle(el);
      return {
        linked: style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.boxShadow !== "none",
        visible: rect.top >= top - 1 && rect.top < bounds.bottom - 22,
        bounds: [Math.round(top), Math.round(bounds.bottom), Math.round(rect.top), Math.round(rect.bottom)],
      };
    });
    assert.ok(result.linked && result.visible, path + " " + JSON.stringify(result));
  }
  async function type(path, text) {
    await input.waitFor();
    assert.equal(await input.getAttribute("data-field"), path);
    assert.ok(await input.evaluate((el) => el === document.activeElement));
    if (!phone) await verify(path);
    await input.fill(text);
    if (!phone) {
      assert.equal(await field(path).inputValue(), text);
      assert.ok(
        await input.evaluate((el) => el === document.activeElement && el.selectionStart === el.value.length),
      );
    }
  }
  let stage = "cover";
  try {
    const site = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = site.ownerId;
    await go(p, "hero", false);
    await press("heroTitle");
    await type("heroTitle", "느린 오후의 커피");
    await tap(p.getByRole("button", { name: "다음 문구", exact: true }));
    await input.waitFor();
    const next = await input.getAttribute("data-field");
    assert.notEqual(next, "heroTitle");
    if (!phone) await verify(next);
    await tap(p.locator(".write-done"));
    await press("tagline");
    await type("tagline", "매일 굽는 빵과 향긋한 커피");
    if (!phone) await capture(p, "linked-hero-" + width);
    await tap(p.locator(".write-done"));
    stage = "nested button settings";
    await press("actions.0.label");
    await field("actions.0.label").waitFor();
    await right.locator('[data-field="actions.0.label"]:focus').waitFor();
    await verify("actions.0.label");
    await field("actions.0.label").fill("메뉴 살펴보기");
    await field("actions.0.target").focus();
    await verify("actions.0.target");
    stage = "service title";
    await go(p, "services", false);
    assert.equal(await right.locator("[data-linked-field]").count(), 0);
    const i = site.draft.services.length - 1;
    const label = "services." + i + ".title";
    await tap(canvas.locator('[data-path="' + label + '"] h3'));
    await type(label, "주말의 스페셜");
    if (!phone) await capture(p, "linked-service-" + width);
    await tap(p.locator(".write-done"));
    if (phone) {
      await inspector(p);
      await verify(label);
      await capture(p, "linked-service-" + width);
      await go(p, "services", false);
    }
    stage = "service details";
    const detail = "services." + i + ".description";
    await press(detail);
    await type(detail, "직접 구운 빵과 제철 과일을 함께 내요.");
    await tap(p.locator(".write-done"));
    await inspector(p);
    await verify(detail);
    await assertLayout(p, stage);
    if (width === 320 || width === 1440)
      assert.deepEqual(await accessibilityIssues(p), [], "sidebar highlight accessibility");
    stage = "current photo and restored control";
    await go(p, "hero", false);
    await tap(canvas.locator("[data-picture=hero]"));
    await verify("hero");
    assert.equal(await right.locator(".edit-crop img").count(), 1);
    await capture(p, "linked-photo-" + width);
    await tap(right.locator(".share-cancel-pick"));
    await inspector(p);
    await verify("hero");
    stage = "shared field";
    await editField(p, "region", "서울");
    await go(p, "about", false);
    await press("region");
    await type("region", "서울 연남동");
    await tap(p.locator(".write-done"));
    await inspector(p);
    await verify("region");
    const current = await saved(p, uid, "about");
    assert.equal(current.draft.name, site.draft.name);
    assert.equal(current.draft.region, "서울 연남동");
    assert.equal(current.draft.services[i].title, "주말의 스페셜");
    assert.equal(current.draft.services[i].description, "직접 구운 빵과 제철 과일을 함께 내요.");
    assert.equal(current.draft.actions[0].label, "메뉴 살펴보기");
    assert.deepEqual(current.draft.projects, site.draft.projects);
    await p.reload();
    await step(p, "about");
    assert.equal(await right.locator("[data-linked-field]").count(), 0);
    assert.deepEqual((await saved(p, uid)).draft, current.draft);
    assert.deepEqual(errors, []);
    console.log("PASS linked", width, "caret, actions, services, photo, shared field, restored");
  } catch (e) {
    console.error(
      "FAIL linked",
      width,
      stage,
      e.message.slice(0, 360),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-4),
      errors,
    );
    await capture(p, "linked-fail-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
