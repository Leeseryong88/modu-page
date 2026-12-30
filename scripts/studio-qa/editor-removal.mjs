// Deletion is a reversible draft state, until the server confirms the final save.
import assert from "node:assert/strict";
import { begin, cases, cleanup, closeQA, contextAt, identity, sizes, base } from "./editor-fixtures.mjs";
import {
  openMap,
  restoreSlide,
  manage,
  capture,
  saved,
  field,
  go,
  assertLayout,
  step,
} from "./editor-actions.mjs";

const dir = ".local/modu-qa/editor";
const choice = cases.find((c) => c.kind === "industry" && c.title === "카페");
async function verify(viewport) {
  const user = identity(),
    context = await contextAt(viewport);
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
  try {
    const first = await begin(p, choice, user);
    await assertLayout(p, "overview " + viewport[0]);
    if (viewport[0] === 1440) await capture(p, "strip-overview");
    let map = await openMap(p);
    assert.equal(await map.locator(".mode-slider,.gs-toggle").count(), 0);
    assert.ok((await map.locator(".strip-zone").count()) >= 4);
    await map.locator('.strip-zone[data-region="about"]').click();
    await step(p, "about");
    const copy = "복구할 소개 " + viewport[0];
    await field(p, "about", copy);
    map = await openMap(p);
    await map.locator(".go-sheet").getByText(copy, { exact: false }).first().waitFor({ state: "attached" });
    if (viewport[0] < 1024) await p.keyboard.press("Escape");
    await manage(p, "해당 영역 삭제하기");
    await p.locator(".studio:not([data-slide=about])").waitFor();
    const staged = await saved(p, first.ownerId);
    assert.equal(staged.draft.about, copy);
    assert.deepEqual(staged.draft.navigation.pendingRemoval, ["about"]);
    await p.reload();
    await step(p, staged.guide.current);
    map = await openMap(p);
    const undo = map.locator('[data-removed="about"]');
    assert.equal(await undo.locator("del").count(), 1);
    assert.equal(await map.locator('.strip-zone[data-region="about"]').count(), 0);
    await assertLayout(p, "restore " + viewport[0]);
    if ([375, 1440].includes(viewport[0])) await capture(p, "strip-restore-" + viewport[0]);
    await restoreSlide(p, "about");
    await step(p, "about");
    assert.ok((await p.locator('.work-canvas [data-path="about"]').textContent()).includes(copy));
    await manage(p, "해당 영역 삭제하기");
    await go(p, "review");
    await saved(p, first.ownerId, "review");
    const finish = p.getByRole("button", { name: "비공개 저장", exact: true });
    await finish.click();
    await p.getByRole("button", { name: "계속 편집", exact: true }).click();
    const pending = p.locator(".gs-review .removal-summary");
    await pending.waitFor();
    const submit = p.getByRole("button", { name: "삭제하고 저장", exact: true });
    if (viewport[0] === 1440) {
      // Use the same context router as the local-only request guard.
      // A one-shot page router can hand requests back to it twice.
      await context.route(
        base + "/api/site",
        (r) =>
          r.request().method() === "PUT"
            ? r.fulfill({ status: 503, json: { error: "저장 실패" } })
            : r.fallback(),
        { times: 1 },
      );
      await finish.click();
      const [failed] = await Promise.all([
        p.waitForResponse((r) => r.url() === base + "/api/site" && r.request().method() === "PUT"),
        submit.click(),
      ]);
      assert.equal(failed.status(), 503);
      await p.locator(".editor-errors").waitFor();
      await pending.waitFor();
      await pending.locator("[data-restore=about]").click();
      await go(p, "about");
      assert.equal(await p.locator('.sidebar-body [data-field="about"]').inputValue(), copy);
      await manage(p, "해당 영역 삭제하기");
      await go(p, "review");
      await saved(p, first.ownerId, "review");
    }
    await finish.click();
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site" && r.request().method() === "PUT"),
      submit.click(),
    ]);
    assert.equal(response.status(), 200);
    await pending.waitFor({ state: "detached" });
    const done = await saved(p, first.ownerId, "review");
    assert.equal(done.draft.about, "");
    assert.equal(done.draft.navigation.pendingRemoval, undefined);
    assert.equal(done.draft.navigation.names.about, undefined);
    assert.deepEqual(done.draft.projects, first.draft.projects);
    await p.reload();
    await step(p, "review");
    map = await openMap(p);
    assert.equal(await map.locator('[data-removed="about"]').count(), 0);
    assert.equal(await map.locator('[data-step="about"]').count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS restore and commit", viewport[0]);
  } catch (e) {
    console.error(
      "FAIL",
      viewport[0],
      e.message.slice(0, 220),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
    );
    await capture(p, "strip-failed-" + viewport[0], dir).catch(() => {});
    process.exitCode = 1;
  } finally {
    try {
      await p.close();
      await context.unrouteAll({ behavior: "wait" });
    } finally {
      try {
        await context.close();
      } finally {
        await cleanup(user);
      }
    }
  }
}
const widths = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!widths.length || widths.includes(size[0])) await verify(size);
} finally {
  await closeQA();
}
