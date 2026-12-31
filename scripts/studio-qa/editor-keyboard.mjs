// Navigate, edit labels and insert a section using only the keyboard.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture, saved, step } from "./editor-actions.mjs";

const run = process.env.QA_RUN || "keyboard";
assert.match(run, /^[a-z0-9-]{1,40}$/);
async function test(p, user) {
  const site = await begin(p, { kind: "example", slug: "cafe" }, user);
  const compact = await p.locator(".gs-jump").isVisible();
  async function strip() {
    if (await p.locator(".publication-dialog").isVisible()) {
      await p.keyboard.press("Escape");
      await p.locator(".publication-dialog").waitFor({ state: "detached" });
    }
    const jump = p.locator(".gs-jump");
    if (compact && (await jump.getAttribute("aria-expanded")) !== "true") await jump.press("Enter");
    const map = p.locator(".studio-map");
    await map.locator('[data-step="hero"]').waitFor();
    return map;
  }
  async function enter(id, key = "Enter") {
    const map = await strip();
    await map.locator('[data-step="' + id + '"]').press(key);
    await step(p, id);
    await p.waitForFunction(
      () =>
        !!document.activeElement?.closest(
          ".sidebar-body,.gm-form,.work-canvas,.slide-tabs,.publication-dialog",
        ),
      null,
      { timeout: 2500 },
    );
    await assertLayout(p, id + " keyboard");
  }
  await enter("menu");
  const name = p.locator('.gm-form [data-field="name"]');
  await p.locator('.gm-form input[data-field="name"]:focus').waitFor({ timeout: 2500 });
  assert.ok(await name.evaluate((e) => document.activeElement === e));
  await p.keyboard.press("Control+a");
  await p.keyboard.insertText("키보드로 만든 찻집");
  await enter("hero", "Space");
  await enter("services");
  const layoutKey = '[data-layout-for="about"]';
  await (await strip()).locator(layoutKey).press("Enter");
  const layout = p.locator('.slide-comparison[data-compare="layout"]');
  await layout.locator('[data-preset="right"]').press("Space");
  await p.keyboard.press("Escape");
  await layout.waitFor({ state: "detached" });
  await step(p, "services");
  await p.locator((compact ? ".gs-jump" : layoutKey) + ":focus").waitFor({ timeout: 2500 });
  const map = await strip();
  await map.locator('[data-rename="services"]').press("Enter");
  const input = map.locator('[data-menu-input="services"]');
  await input
    .evaluate((el) => el === document.activeElement)
    .then((value) => assert.ok(value, "rename focus"));
  await p.keyboard.press("Control+a");
  await p.keyboard.insertText("계절 메뉴");
  await p.keyboard.press("Enter");
  await map.locator('[data-rename="services"]:focus').waitFor({ timeout: 2500 });
  const order = () =>
    map.locator(".strip-grip").evaluateAll((nodes) => nodes.map((e) => e.parentNode.dataset.label));
  const before = await order();
  const first = map.locator(".strip-grip").first();
  await first.press("Alt+ArrowDown");
  assert.deepEqual(await order(), [before[1], before[0], ...before.slice(2)]);
  await p.keyboard.press("Alt+ArrowUp");
  assert.deepEqual(await order(), before);
  if (compact) await map.locator(".strip-add").press("Enter");
  await map.locator('[data-after="services"]').press("Space");
  await p.locator('[data-slide-type="faq"]').press("Enter");
  const faq = await p.locator(".work-canvas .fo-section-faq").getAttribute("data-part");
  await step(p, faq);
  await p.locator(".slide-add-item").press("Enter");
  await p.locator(".canvas-writing textarea:focus").waitFor();
  await p.keyboard.insertText("영업시간은요?");
  await p.locator(".write-done").press("Enter");
  await enter("review");
  await enter("hero");
  assert.equal(
    await p.evaluate(() => document.activeElement.matches("input,textarea,[contenteditable=true]")),
    false,
  );
  const result = await saved(p, site.ownerId, "hero");
  assert.equal(result.draft.name, "키보드로 만든 찻집");
  assert.equal(result.draft.navigation.names.services, "계절 메뉴");
  assert.equal(result.draft.blocks.find((b) => b.id === faq).data.faq[0].question, "영업시간은요?");
  assert.deepEqual(result.draft.projects, site.draft.projects);
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ]) {
    if (selected.length && !selected.includes(size[0])) continue;
    const user = identity();
    const ctx = await contextAt(size);
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.name));
    try {
      await test(p, user);
      assert.deepEqual(errors, []);
      console.log("PASS keyboard", size[0]);
    } catch (error) {
      process.exitCode = 1;
      console.error(
        "FAIL keyboard",
        size[0],
        error.message.split("\n")[0].slice(0, 130),
        error.stack
          .split("\n")
          .filter((l) => l.includes("editor-keyboard"))
          .map((l) => l.split("mjs:")[1]?.split(")")[0]),
        await p.evaluate(() => [document.activeElement.localName, document.activeElement.className]),
      );
      await capture(p, run + "-" + size[0]).catch(() => {});
    } finally {
      await ctx.close();
      await cleanup(user);
    }
  }
} finally {
  await closeQA();
}
