// Emulate a response disappearing after an autosave was committed, with a
// second edit still in the browser. A real competing writer must still win.
import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import { capture, field, go, inspector, saved, step } from "./editor-actions.mjs";

const user = identity();
const context = await contextAt([375, 812]);
const p = await context.newPage();
const run = process.env.QA_RUN || "receipt";
assert.match(run, /^[a-z0-9-]{1,40}$/);
function holdNextWrite() {
  const hold = Promise.withResolvers();
  const committed = Promise.withResolvers();
  const timer = setTimeout(() => committed.reject(new Error("Missing draft request")), 30000);
  timer.unref();
  return {
    release: hold.resolve,
    committed: committed.promise,
    async intercept(route) {
      try {
        assert.equal(route.request().method(), "PUT");
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        committed.resolve(route.request().postDataJSON().writeId);
        await hold.promise;
        await route.abort("connectionreset");
      } catch (error) {
        committed.reject(error);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

let firstWrite;
let undoWrite;
let offlineWrite;
try {
  const site = await begin(p, { kind: "example", slug: "cafe" }, user);
  const read = async () => (await db.doc("sites/" + site.ownerId).get()).data();
  await go(p, "menu");
  const before = await saved(p, site.ownerId, "menu");
  const requests = [];
  p.on("request", (r) => {
    if (r.url() === base + "/api/site" && r.method() === "PUT") requests.push(r.postDataJSON().revision);
  });
  firstWrite = holdNextWrite();
  await p.route(base + "/api/site", firstWrite.intercept, { times: 1 });
  const name = "느린 날의 카페";
  await field(p, "name", name);
  const writeId = await firstWrite.committed;
  const first = await read();
  assert.ok(writeId);
  assert.equal(first.lastDraftWrite, writeId);
  assert.deepEqual(first.draft, { ...before.draft, name });
  assert.equal(first.revision, before.revision + 1);
  const finalName = "느린 날의 커피와 차";
  await field(p, "name", finalName);
  await field(p, "menu.services", "오늘의 추천");
  await go(p, "hero");
  await field(p, "tagline", "편안한 오후를 위한 한 잔");
  assert.equal(requests.length, 1, "An in-flight write must block concurrent saves");
  firstWrite.release();
  await p
    .locator('.editor-errors, .studio-save[aria-label*="저장 완료"]')
    .first()
    .waitFor({ state: "attached", timeout: 35000 });
  const retry = p.locator(".editor-errors").getByText("다시 시도");
  if (await retry.isVisible()) {
    console.log("retry requested");
    await retry.click();
    await p
      .locator('.editor-errors, .studio-save[aria-label*="저장 완료"]')
      .first()
      .waitFor({ state: "attached" });
  }
  assert.equal(
    await p.locator(".editor-errors").getByText("최신 초안 열기").count(),
    0,
    "false conflict after our own successful save",
  );
  const latest = await saved(p, site.ownerId, "hero");
  assert.deepEqual(requests, [before.revision, first.revision]);
  assert.equal(latest.revision, first.revision + 1);
  const expected = structuredClone(first.draft);
  expected.name = finalName;
  expected.navigation.names.services = "오늘의 추천";
  expected.tagline = "편안한 오후를 위한 한 잔";
  assert.deepEqual(latest.draft, expected);
  await p.reload();
  await step(p, "hero");
  // The name control belongs to the menu slide. Verify the result on
  // the live cover without changing the restored selection or revision.
  assert.equal(await p.locator(".work-canvas h1").textContent(), finalName);
  await inspector(p);
  assert.equal(await p.locator('.sidebar-body [data-field="tagline"]').inputValue(), expected.tagline);
  assert.deepEqual((await read()).draft, expected);
  console.log("PASS delayed and lost autosave response, newer edits and restored step");

  // Undo while a write is in progress. The browser returns to the original
  // text, but the server now needs a second write restoring it.
  undoWrite = holdNextWrite();
  await p.route(base + "/api/site", undoWrite.intercept, { times: 1 });
  await field(p, "tagline", "급히 적어 둔 문구");
  await undoWrite.committed;
  await p.locator('.work-history [aria-label="실행 취소"]').click();
  await inspector(p);
  assert.equal(await p.locator('.sidebar-body [data-field="tagline"]').inputValue(), expected.tagline);
  undoWrite.release();
  const reverted = await saved(p, site.ownerId, "hero");
  assert.deepEqual(reverted.draft, expected);
  assert.equal(reverted.revision, latest.revision + 2);
  console.log("PASS undo before an autosave response arrives");

  offlineWrite = holdNextWrite();
  await p.route(base + "/api/site", offlineWrite.intercept, { times: 1 });
  await field(p, "tagline", "오늘만 준비한 차와 케이크");
  const interrupted = await offlineWrite.committed;
  assert.notEqual(interrupted, writeId);
  const unsent = "직접 구운 케이크와 오늘의 차를 준비했어요";
  await field(p, "tagline", unsent);
  await context.setOffline(true);
  offlineWrite.release();
  await p.waitForFunction(
    ({ id, unsent }) =>
      Object.keys(localStorage).some((key) => {
        if (!key.startsWith("modu:pending:")) return false;
        const copy = JSON.parse(localStorage.getItem(key));
        return copy.writeId === id && copy.content.tagline === unsent;
      }),
    { id: interrupted, unsent },
  );
  const state = await context.storageState({ indexedDB: true });
  await p.close();
  assert.equal((await read()).lastDraftWrite, interrupted);
  const reopened = await contextAt([375, 812], state);
  try {
    const again = await reopened.newPage();
    await again.goto("/dashboard/editor");
    await again.locator(".recovery-dialog").waitFor();
    assert.equal(
      await again
        .locator(".recovery-dialog")
        .getByText(/내려받|다운로드/)
        .count(),
      0,
    );
    await again.locator(".recovery-dialog").getByText("이어서 편집하기").click();
    await step(again, "hero");
    await inspector(again);
    assert.equal(await again.locator('.sidebar-body [data-field="tagline"]').inputValue(), unsent);
    const after = await saved(again, site.ownerId, "hero");
    assert.deepEqual(after.draft, { ...expected, tagline: unsent });
    assert.equal(after.revision, reverted.revision + 2);
    await again.waitForFunction(
      () => !Object.keys(localStorage).some((key) => key.startsWith("modu:pending:")),
    );
    console.log("PASS closed offline with an acknowledged write and new unsent edits");
  } finally {
    await reopened.close();
  }
  // This retained copy belongs to the same account but the current server
  // version is newer than its receipt. It must not overwrite the newer edit.
  const current = await read();
  const stale = await contextAt([375, 812], state);
  try {
    const second = await stale.newPage();
    await second.goto("/dashboard/editor");
    const dialog = second.locator(".recovery-dialog");
    await dialog.waitFor();
    assert.equal(await dialog.getByText("이어서 편집하기").count(), 0);
    assert.equal(await dialog.getByText(/내려받|다운로드/).count(), 0);
    await dialog.getByText("서버에 저장된 내용 사용").click();
    await dialog.waitFor({ state: "detached" });
    await step(second, "hero");
    assert.deepEqual(await saved(second, site.ownerId, "hero"), current);
    console.log("PASS stale copy blocked even on the same account");
  } finally {
    await stale.close();
  }
} catch (e) {
  process.exitCode = 1;
  console.error(
    "FAIL receipt",
    e.name,
    e.message.split("\n")[0].slice(0, 120),
    e.stack
      .split("\n")
      .filter((s) => s.includes("editor-receipt"))
      .map((s) => s.split("mjs:")[1]?.split(")")[0]),
  );
  await capture(p, run + "-receipt").catch(() => {});
} finally {
  firstWrite?.release();
  undoWrite?.release();
  offlineWrite?.release();
  await context.close();
  try {
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
