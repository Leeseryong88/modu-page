// A pending autosave must not disable or move an enabled confirmation
// between pointerdown and pointerup. The request is held until release.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { capture, go, manage, saved } from "./editor-actions.mjs";

async function check(size) {
  const [width] = size;
  const user = identity(),
    ctx = await contextAt(size),
    p = await ctx.newPage();
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.name));
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const writes = [];
  try {
    const site = await begin(p, { kind: "industry", title: "개발자", specialty: "" }, user);
    await go(p, "about");
    await manage(p, "해당 영역 삭제하기");
    await go(p, "review");
    const first = await saved(p, site.ownerId, "review");
    assert.deepEqual(first.draft.navigation.pendingRemoval, ["about"]);
    const review = p.locator(".gs-bottom").getByRole("button", { name: "비공개 저장" });
    const dialog = p.locator(".confirm-removal");
    const confirm = dialog.getByRole("button", { name: "삭제하고 저장" });
    const address = p.locator("#field-slug");
    await address.fill("cancel-edit-" + width);
    await review.click();
    await dialog.getByRole("button", { name: "계속 편집" }).click();
    await dialog.waitFor({ state: "detached" });
    const baseline = await saved(p, site.ownerId, "review");
    assert.deepEqual(baseline.draft, first.draft);
    assert.equal(baseline.draftSlug, "cancel-edit-" + width);
    assert.equal(baseline.revision, first.revision + 1);
    await p.route("**/api/site", async (route) => {
      if (route.request().method() === "PUT") {
        writes.push(route.request().postDataJSON().content.navigation.pendingRemoval ?? []);
        await gate;
      }
      await route.continue().catch(() => {});
    });
    // Make an edit with the user already on the final screen, then review
    // pending removals immediately. The normal debounce is 700 ms.
    const slug = "press-test-" + width;
    await address.fill(slug);
    await review.click();
    await confirm.waitFor();
    const box = await confirm.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await p.waitForTimeout(1200);
    const disabled = await confirm.isDisabled();
    const active = writes.length;
    await p.mouse.up();
    release();
    console.log("press", width, "disabled", disabled, "writes before release", active);
    assert.equal(disabled, false, "enabled action lost while pressed");
    assert.equal(active, 0);
    await p.locator(".confirm-removal").waitFor({ state: "detached" });
    const final = await saved(p, site.ownerId, "review");
    assert.equal(final.draftSlug, slug);
    assert.equal(final.draft.about, "");
    assert.equal(final.draft.navigation.pendingRemoval, undefined);
    assert.deepEqual(final.draft.projects, baseline.draft.projects);
    assert.equal(final.revision, baseline.revision + 1);
    assert.deepEqual(writes, [[]]);
    assert.deepEqual(problems, []);
    console.log("PASS single acknowledgement after held press", width);
  } catch (e) {
    release();
    process.exitCode = 1;
    console.error("FAIL held press", width, e.message.split("\n")[0].slice(0, 140));
    await capture(p, "held-press-" + width).catch(() => {});
  } finally {
    release();
    await ctx.close();
    await cleanup(user);
  }
}
const widths = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [390, 430, 768, 1440];
try {
  for (const size of sizes) if (widths.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
