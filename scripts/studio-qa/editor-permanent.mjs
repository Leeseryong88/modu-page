// Only the chosen slide should leave the draft on explicit permanent deletion.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes, db } from "./editor-fixtures.mjs";
import {
  addSlide,
  assertLayout,
  capture,
  closeMap,
  field,
  go,
  labelTools,
  openMap,
  restoreSlide,
  saved,
  step,
} from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size,
    ctx = await contextAt(size),
    p = await ctx.newPage(),
    user = identity(),
    errors = [];
  const tap = (el) => (width <= 768 ? el.tap() : el.click());
  const dialog = p.locator(".removed-dialog");
  const erase = dialog.getByRole("button", { name: "완전 삭제", exact: true });
  const shots = [320, 390, 1024, 1440].includes(width);
  let stage = "start";
  p.on("pageerror", (e) => errors.push(e.name));
  async function mark(id) {
    const tools = await labelTools(p, id);
    await tools.locator(".strip-remove").click();
    await (await openMap(p)).locator('[data-removed="' + id + '"]').waitFor();
  }
  async function open(id) {
    const map = await openMap(p);
    const removed = map.locator('[data-removed="' + id + '"]');
    await tap(removed.locator("del"));
    assert.equal(await dialog.count(), 0);
    assert.ok(await removed.isVisible());
    await tap(removed.locator(".removed-settings"));
    await dialog.waitFor();
    await assertLayout(p, stage);
  }
  try {
    const start = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = start.ownerId;
    const extra = await addSlide(p, "hero", "about");
    await field(p, "about", "유지할 글");
    await go(p, "hero", false);
    stage = "one row";
    const tools = await labelTools(p, extra);
    await tools.locator("input").fill("계절 이야기");
    const bounds = await tools.evaluate((t) => {
      const list = [...t.querySelectorAll(".strip-arrange button")];
      return {
        rows: new Set(list.map((b) => b.getBoundingClientRect().top)).size,
        count: list.length,
        clipped:
          list.some(
            (b) =>
              b.scrollWidth > b.clientWidth + 1 ||
              b.getBoundingClientRect().right > t.getBoundingClientRect().right + 1,
          ) || t.scrollWidth > t.clientWidth + 1,
      };
    });
    assert.deepEqual(bounds, { rows: 1, count: 3, clipped: false });
    assert.equal(await tools.getByRole("button", { name: /위로 이동|아래로 이동/ }).count(), 0);
    if (shots) await capture(p, "action-row-" + width);
    if (width === 390 || width === 1440) assert.deepEqual(await accessibilityIssues(p), [], "label tools");
    await tools.locator(".strip-done").click();
    stage = "two pending";
    await mark(extra);
    await mark("about");
    const staged = await saved(p, uid);
    assert.deepEqual(staged.draft.navigation.pendingRemoval, [extra, "about"]);
    await open(extra);
    if (shots) await capture(p, "action-modal-" + width);
    if (width === 390 || width === 1440) assert.deepEqual(await accessibilityIssues(p), [], "gear dialog");
    await dialog.locator(".dialog-close").click();
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual((await saved(p, uid)).draft, staged.draft);
    await open(extra);
    if (width === 1440) {
      stage = "failed save";
      await p.route(
        "**/api/site",
        (r) =>
          r.request().method() === "PUT"
            ? r.fulfill({ status: 503, json: { error: "일시적인 저장 오류" } })
            : r.continue(),
        { times: 1 },
      );
      await erase.click();
      await dialog.locator('[role="alert"]').waitFor();
      assert.deepEqual((await db.doc("sites/" + uid).get()).data().draft, staged.draft);
    }
    stage = "one permanent";
    await tap(erase);
    await dialog.waitFor({ state: "detached" });
    const map = await openMap(p);
    assert.equal(await map.locator('[data-label="' + extra + '"]').count(), 0);
    assert.equal(await map.locator('[data-removed="about"]').count(), 1);
    const removed = await saved(p, uid);
    assert.deepEqual(removed.draft.navigation.pendingRemoval, ["about"]);
    assert.ok(!removed.draft.blocks?.some((b) => b.id === extra));
    assert.ok(!JSON.stringify(removed.draft).includes(extra));
    assert.equal(removed.draft.about, start.draft.about);
    assert.deepEqual(removed.draft.projects, start.draft.projects);
    await restoreSlide(p, "about");
    await go(p, "hero", false);
    const hero = await saved(p, uid, "hero");
    assert.equal(hero.draft.about, start.draft.about);
    stage = "no resurrection";
    await field(p, "tagline", "다른 슬라이드의 수정");
    await saved(p, uid);
    await p.locator('.work-history [aria-label="실행 취소"]').click();
    assert.deepEqual((await saved(p, uid)).draft, hero.draft);
    await p.locator('.work-history [aria-label="실행 취소"]').click();
    assert.ok(!JSON.stringify((await saved(p, uid)).draft).includes(extra));
    await p.locator('.work-history [aria-label="다시 실행"]').click();
    await saved(p, uid);
    stage = "base permanent";
    await mark("about");
    await open("about");
    await tap(erase);
    await dialog.waitFor({ state: "detached" });
    await closeMap(p);
    const result = await saved(p, uid);
    assert.equal(result.draft.about, "");
    assert.deepEqual(result.draft.projects, start.draft.projects);
    assert.ok(!result.draft.navigation.pendingRemoval?.length);
    await p.reload();
    await step(p, result.guide.current);
    const reopened = await openMap(p);
    assert.equal(await reopened.locator('[data-label="about"],[data-label="' + extra + '"]').count(), 0);
    assert.equal(await reopened.locator("[data-removed]").count(), 0);
    assert.deepEqual((await saved(p, uid)).draft, result.draft);
    assert.deepEqual(errors, []);
    console.log("PASS permanent", width, "one row, modal, isolated delete, undo, reload");
  } catch (e) {
    console.error(
      "FAIL permanent",
      width,
      stage,
      e.message.slice(0, 450),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
    );
    await capture(p, "permanent-fail-" + width).catch(() => {});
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
