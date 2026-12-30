// A long real page tests the drop zones outside the initial viewport.
// Keyboard focus on the grip and the visible slide on the canvas can differ.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import {
  addSlide,
  assertLayout,
  capture,
  closeMap,
  dragSlide,
  labelTools,
  openMap,
  rename,
  saved,
  step,
} from "./editor-actions.mjs";

async function check([width, height]) {
  const ctx = await contextAt([width, height]);
  const p = await ctx.newPage(),
    user = identity(),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  const touch = width <= 768;
  const frame = () =>
    p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  let stage = "start";
  try {
    const { ownerId } = await begin(p, { kind: "example", slug: "diver" }, user);
    const id = await addSlide(p, "hero", "about");
    await rename(p, id, "장비 대여");
    const current = await addSlide(p, id, "services");
    const map = await openMap(p);
    const grip = map.locator('[data-label="' + id + '"] .strip-grip');
    const thumbnail = map.locator('[data-region="' + id + '"]');
    async function order() {
      await frame();
      return map.locator(".strip-zone").evaluateAll((nodes) => nodes.map((el) => el.dataset.region));
    }
    async function visible(index) {
      await frame();
      const position = await grip.evaluate((el) => {
        const box = el.closest(".strip-viewport"),
          v = box.getBoundingClientRect(),
          r = el.getBoundingClientRect();
        return {
          focus: document.activeElement === el,
          visible: r.y >= v.y - 1 && r.bottom <= v.bottom + 1,
          index: [...box.querySelectorAll(".strip-grip")].indexOf(el),
        };
      });
      assert.equal(position.index, index);
      assert.ok(position.focus, "keyboard focus after moving " + index);
      assert.ok(position.visible, "visible label after moving " + index);
    }
    const rows = await order();
    assert.equal(rows[2], id);
    const distance = await map.locator(".strip-viewport").evaluate((e) => e.scrollHeight - e.clientHeight);
    assert.ok(distance > 50);
    stage = "auto-scroll";
    await dragSlide(p, grip, "end", touch);
    assert.deepEqual(await order(), [...rows.slice(0, 2), ...rows.slice(3), id]);
    assert.equal((await saved(p, ownerId, current)).draft.navigation.order.at(-1), id);
    await dragSlide(p, grip, "start", touch);
    assert.deepEqual(await order(), rows);
    const original = (await saved(p, ownerId, current)).draft;
    assert.equal(original.navigation.order[0], id);
    if (!touch) {
      stage = "Escape";
      for (const handle of [grip, thumbnail]) {
        await dragSlide(p, handle, "end", false, true);
        assert.deepEqual(await order(), rows, "Escape cancels the move");
        assert.deepEqual((await saved(p, ownerId, current)).draft, original);
      }
    }
    stage = "keyboard";
    const count = await map.locator(".strip-grip").count();
    await grip.focus();
    for (let i = 1; i < count; i++) {
      await p.keyboard.press("Alt+ArrowDown");
      await visible(i);
    }
    for (let i = count - 2; i >= 0; i--) {
      await p.keyboard.press("Alt+ArrowUp");
      await visible(i);
    }
    assert.deepEqual(await order(), rows);
    stage = "actions";
    const tools = await labelTools(p, id);
    const actions = tools.locator(".strip-arrange button");
    assert.equal(await actions.count(), 3);
    assert.equal(
      await actions.evaluateAll((nodes) => new Set(nodes.map((el) => el.getBoundingClientRect().y)).size),
      1,
    );
    assert.equal(await tools.getByRole("button", { name: /위로 이동|아래로 이동/ }).count(), 0);
    await tools.locator(".strip-done").click();
    await dragSlide(p, grip, "end", touch);
    await closeMap(p);
    await assertLayout(p, stage);
    stage = "restore";
    const last = (await saved(p, ownerId, current)).draft;
    assert.equal(last.navigation.order.at(-1), id);
    await p.reload();
    await step(p, current);
    await openMap(p);
    assert.deepEqual(await order(), [...rows.slice(0, 2), ...rows.slice(3), id]);
    assert.deepEqual((await saved(p, ownerId, current)).draft, last);
    assert.deepEqual(errors, []);
    console.log("PASS reorder", width, rows.length, "regions, scroll", distance);
  } catch (e) {
    console.error("FAIL reorder", width, stage, e.message.slice(0, 400));
    await capture(p, "reorder-failed-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}

const selected = process.argv.slice(2).map(Number);
try {
  for (const size of [
    [320, 568],
    [390, 844],
    [1024, 545],
    [1440, 720],
  ])
    if (!selected.length || selected.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
