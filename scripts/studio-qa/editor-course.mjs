// Independent galleries, their actual photos, edit targets, and the public lightbox.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, photos, sizes } from "./editor-fixtures.mjs";
import {
  addSlide,
  assertLayout,
  capture,
  go,
  inspector,
  publish,
  review,
  saved,
  step,
} from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size;
  const touch = width <= 768;
  const tap = (node) => (touch ? node.tap() : node.click());
  const ctx = await contextAt(size);
  const p = await ctx.newPage();
  const user = identity();
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.name));
  const canvas = p.locator(".work-canvas");
  const group = canvas.locator(".fo-choices button");
  const panel = p.locator(".editor-sidebar");
  const controls = panel.locator(".gallery-focus-tools");
  const count = controls.getByRole("combobox", { name: "코스 사진 수" });
  const course = controls.getByRole("button", { name: /^코스(로 보여주기)?$/ });
  const grid = controls.getByRole("button", { name: "일반", exact: true });
  const pick = (n) => count.selectOption(String(n));
  const show = async (n) => {
    await group.nth(n - 1).waitFor();
    assert.equal(await group.count(), n);
    assert.equal(await count.inputValue(), String(n));
  };
  async function append(part, from, n) {
    await tap(panel.locator(".content-panel .cp-add").first());
    await panel.locator(".library-upload input[type=file]").setInputFiles(photos.slice(from, from + n));
    await panel.getByText("갤러리에 " + n + "장 추가", { exact: false }).waitFor({ timeout: 90000 });
    await go(p, part);
  }
  async function linked(path) {
    const active = panel.locator('[data-linked-field="' + path + '"]');
    await active.waitFor();
    assert.equal(await panel.locator("[data-linked-field]").count(), 1);
    assert.ok(
      await active.evaluate((el) => {
        const body = el.closest(".sidebar-body").getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return rect.bottom > body.top && rect.top < body.bottom && getComputedStyle(el).boxShadow !== "none";
      }),
      "highlight in view " + path,
    );
  }
  let stage = "original";
  try {
    const isFlorist = width === 375;
    const slug = isFlorist ? "florist" : width === 430 ? "cafe" : "chef";
    const first = await begin(p, { kind: "example", slug }, user);
    const uid = first.ownerId;
    await go(p, "projects");
    const original = first.draft.projects;
    if (slug === "chef") await show(5);
    else {
      assert.equal(await group.count(), isFlorist ? 3 : 0);
      await tap(course);
    }
    stage = "change original count and mode";
    await pick(2);
    await show(2);
    assert.equal(await canvas.locator(".fo-works article").count(), original.length - 2);
    await tap(controls.getByRole("button", { name: "코스 사진 한 장 줄이기" }));
    await show(1);
    await tap(controls.getByRole("button", { name: "코스 사진 한 장 늘리기" }));
    await tap(grid);
    assert.equal(await group.count(), 0);
    assert.equal(await canvas.locator(".fo-works article").count(), original.length);
    await tap(course);
    await show(2);
    assert.deepEqual((await saved(p, uid)).draft.projects, original);
    stage = "add and independently configure a gallery";
    const second = await addSlide(p, "projects", "projects");
    await inspector(p);
    assert.equal(await grid.getAttribute("aria-pressed"), "true");
    await tap(course);
    assert.equal(await course.getAttribute("aria-pressed"), "true");
    await controls.getByText(/사진을 추가하면/).waitFor();
    const total = width === 1440 ? 27 : 7;
    await append(second, 0, total);
    const before = (await saved(p, uid, second)).draft;
    const inserted = before.blocks.find((b) => b.id === second).data.projects;
    assert.equal(inserted.length, total);
    assert.deepEqual(before.projects, original);
    const n = total === 27 ? 13 : 6;
    await pick(n);
    await show(n);
    assert.equal(await canvas.locator(".fo-works article").count(), total - n);
    assert.equal(await count.locator("option").count(), total);
    await assertLayout(p, stage);
    if (width === 1440 || width === 320)
      assert.deepEqual(await accessibilityIssues(p), [], "gallery accessibility");
    await capture(p, "course-" + width);
    stage = "pick photo and edit its own text";
    if (touch) await go(p, second, false);
    await tap(group.nth(n - 1));
    const path = "projects." + (n - 1) + ".title";
    const selected = canvas.locator(".fo-pick-copy h3");
    assert.equal(await selected.textContent(), inserted[n - 1].title);
    if (!touch) await linked(path);
    await tap(selected);
    const inline = canvas.locator(".canvas-writing textarea");
    await inline.waitFor();
    if (!touch) {
      await linked(path);
      assert.ok(await inline.evaluate((el) => el === document.activeElement));
    }
    const title = "마지막 코스 " + width;
    await inline.fill(title);
    if (!touch) assert.equal(await panel.locator('[data-field="' + path + '"]').inputValue(), title);
    await tap(p.locator(".write-done"));
    await inspector(p);
    await linked(path);
    await capture(p, "course-linked-" + width);
    const edited = (await saved(p, uid, second)).draft;
    const expected = structuredClone(inserted);
    expected[n - 1].title = title;
    assert.deepEqual(edited.blocks.find((b) => b.id === second).data.projects, expected);
    assert.deepEqual(edited.projects, original);
    stage = "point to the current picture";
    if (touch) await go(p, second, false);
    await tap(group.nth(n - 1));
    await tap(canvas.locator(".fo-picked .fo-frame"));
    await linked("project:" + inserted[n - 1].id);
    const thumb = panel.locator(".edit-crop img");
    assert.ok((await thumb.getAttribute("src")).includes(inserted[n - 1].image.id));
    await tap(panel.locator(".share-cancel-pick"));
    await go(p, "projects");
    await show(2);
    stage = "refresh";
    await saved(p, uid, "projects");
    await p.reload();
    await step(p, "projects");
    await inspector(p);
    await show(2);
    await go(p, second);
    await show(n);
    const restored = (await saved(p, uid, second)).draft;
    assert.deepEqual(restored, edited);
    stage = "preview and publish both galleries";
    await tap(p.locator(".work-bar .button"));
    const section = (page, id) => page.locator('[data-part="' + id + '"]');
    await canvas.locator(".fo-header").waitFor();
    assert.equal(await section(canvas, "projects").locator(".fo-choices button").count(), 2);
    assert.equal(await section(canvas, second).locator(".fo-choices button").count(), n);
    await tap(p.locator(".work-bar .button"));
    await go(p, "review");
    await review(p);
    const { live } = await publish(p, uid);
    assert.deepEqual(live.content.blocks.find((b) => b.id === second).data.projects, expected);
    const visitor = await ctx.newPage();
    visitor.on("pageerror", (e) => errors.push(e.name));
    await visitor.goto("/" + live.slug);
    const gallery = section(visitor, second);
    await gallery.locator(".fo-selection").waitFor();
    assert.equal(await section(visitor, "projects").locator(".fo-choices button").count(), 2);
    const buttons = gallery.locator(".fo-choices button");
    assert.equal(await buttons.count(), n);
    stage = "course and remainder in the visitor lightbox";
    await tap(buttons.nth(n - 1));
    await gallery.locator(".fo-pick-copy h3").filter({ hasText: title }).waitFor();
    await tap(gallery.locator(".fo-picked .fo-frame"));
    const box = visitor.locator(".lightbox");
    await box.getByRole("heading").filter({ hasText: title }).waitFor();
    await tap(box.getByRole("button", { name: "다음 사진" }));
    await box.getByRole("heading").filter({ hasText: expected[n].title }).waitFor();
    await visitor.keyboard.press("Escape");
    await box.waitFor({ state: "detached" });
    if (total === 27) {
      assert.equal(await gallery.locator(".fo-works article").count(), 12);
      await gallery.locator(".gallery-more").click();
    }
    const rest = await gallery.locator(".fo-works article h3").allTextContents();
    assert.deepEqual(
      rest,
      expected.slice(n).map((row) => row.title),
    );
    assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(errors, []);
    console.log(
      "PASS course",
      width,
      slug,
      "original",
      original.length,
      "added",
      total,
      "course",
      n,
      "title, highlight, reload, visitor",
    );
  } catch (e) {
    console.error(
      "FAIL course",
      width,
      stage,
      e.message.slice(0, 215),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-4),
      errors,
    );
    await capture(p, "course-fail-" + width).catch(() => {});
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
