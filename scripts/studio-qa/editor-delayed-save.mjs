// Hold the automatic write across a user's private save. Reviewing a
// deletion is always possible. Committing it must wait for the server.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { capture, go, saved } from "./editor-actions.mjs";

async function check(size) {
  const ctx = await contextAt(size),
    p = await ctx.newPage(),
    user = identity();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  let writes = 0;
  try {
    const site = await begin(p, { kind: "industry", title: "사진작가", specialty: "" }, user);
    await go(p, "about");
    await p.getByRole("button", { name: "해당 영역 삭제하기", exact: true }).click();
    const initial = await saved(p, site.ownerId);
    assert.deepEqual(initial.draft.navigation.pendingRemoval, ["about"]);
    await p.route("**/api/site", async (route) => {
      if (route.request().method() === "PUT") {
        writes++;
        if (writes === 1) await gate;
      }
      await route.continue().catch(() => {});
    });
    const sending = p.waitForRequest((req) => req.url().endsWith("/api/site") && req.method() === "PUT");
    await go(p, "review");
    await sending;
    await p.locator('.studio-save[aria-label*="저장 중"]').waitFor({ state: "attached" });
    const review = p.locator(".gs-bottom").getByRole("button", { name: "비공개 저장", exact: true });
    assert.ok(await review.isEnabled(), "private save blocked by autosave");
    await review.click();
    const dialog = p.locator(".confirm-removal");
    const finish = dialog.getByRole("button", { name: "삭제하고 저장", exact: true });
    await dialog.waitFor();
    assert.equal(await finish.isDisabled(), true);
    assert.equal(writes, 1);
    release();
    await finish.click();
    await p.waitForFunction(() => !document.querySelector(".removal-summary"));
    const final = await saved(p, site.ownerId, "review");
    assert.equal(final.draft.about, "");
    assert.equal(final.draft.navigation.pendingRemoval, undefined);
    assert.deepEqual(final.draft.projects, site.draft.projects);
    assert.equal(final.revision, initial.revision + 2);
    assert.equal(writes, 2);
    assert.deepEqual(errors, []);
    console.log("PASS delayed save", size[0]);
  } catch (e) {
    console.error(
      "FAIL delayed save",
      size[0],
      e.message.slice(0, 118),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
    );
    await capture(p, "delayed-save-" + size[0]).catch(() => {});
    process.exitCode = 1;
  } finally {
    release();
    await ctx.close();
    await cleanup(user);
  }
}
const widths = process.argv.slice(2).map(Number);
try {
  for (const size of sizes)
    if ((widths.length ? widths : [390, 768, 1440]).includes(size[0])) await check(size);
} finally {
  await closeQA();
}
