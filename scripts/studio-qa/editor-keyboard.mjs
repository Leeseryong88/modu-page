// Follow the guide with Enter, Space and Tab. The visible preview has many
// links and buttons, but a step change should lead to that step's controls.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture, saved, step } from "./editor-actions.mjs";

const run = process.env.QA_RUN || "keyboard";
assert.match(run, /^[a-z0-9-]{1,40}$/);
async function test(p, user) {
  const site = await begin(p, { kind: "example", slug: "cafe" }, user);
  const panel = p.locator(".editor-sidebar .sidebar-body");
  const footer = p.locator(".gs-bottom");
  const forward = footer.locator(".gs-next");
  async function enter(id, trigger, key = "Enter") {
    await trigger.press(key);
    await step(p, id);
    await p.locator(".editor-sidebar .sidebar-body:focus").waitFor({ timeout: 2500 });
    assert.ok(await panel.getAttribute("aria-label"));
    await p.keyboard.press("Tab");
    assert.equal(
      await panel.evaluate((el) => el.contains(document.activeElement)),
      true,
      id + " Tab should reach the current tools",
    );
    await assertLayout(p, id + " keyboard");
  }
  await enter("menu", forward);
  const name = panel.locator('[data-menu-input="name"]');
  assert.ok(await name.evaluate((e) => document.activeElement === e));
  await p.keyboard.press("Control+a");
  await p.keyboard.insertText("키보드로 만든 찻집");
  await enter("hero", forward, "Space");
  await enter("services", forward);
  await enter("hero", footer.locator(".gs-prev"));
  await enter("services", footer.locator(".gs-skip"));
  const compact = await p.locator(".gs-jump").isVisible();
  if (compact) await p.locator(".gs-jump").press("Enter");
  await enter("review", p.locator((compact ? ".gs-dialog" : ".gs-rail") + ' [data-step="review"]'));
  await enter("menu", p.locator('.go-frame:not(.go-map) [data-region="menu"]'));
  if (await p.evaluate(() => navigator.maxTouchPoints > 0)) await forward.tap();
  else await forward.click();
  await step(p, "hero");
  assert.equal(
    await p.evaluate(() => document.activeElement.matches("input,textarea,[contenteditable=true]")),
    false,
  );
  const result = await saved(p, site.ownerId, "hero");
  assert.deepEqual(result.draft, { ...site.draft, name: "키보드로 만든 찻집" });
}
try {
  for (const size of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ]) {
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
