// Returning owners can compare designs and keep their own draft without a file export.
// A comparison or a cancelled choice must leave the server record untouched.
import assert from "node:assert/strict";
import { begin, catalog, cleanup, closeQA, contextAt, db, identity, sizes } from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, saved } from "./editor-actions.mjs";

const run = process.env.QA_RUN || "compare";
assert.match(run, /^[a-z0-9-]{1,40}$/);
const from = { kind: "example", slug: "cafe" };
const to = { kind: "example", slug: "florist" };
const design = catalog.resolveTemplate(to).content;
async function comparison(p, user, width) {
  const site = await begin(p, from, user);
  await go(p, "menu");
  const name = "초안을 보관한 동네 카페";
  await field(p, "name", name);
  await go(p, "about");
  const before = await saved(p, site.ownerId, "about");
  const read = async () => (await db.doc("sites/" + site.ownerId).get()).data();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const open = async () => {
    await p.goto("/examples/" + to.slug);
    await p.locator(".example-use").click();
    await button("기존 초안과 비교").waitFor();
  };
  await open();
  await button("새로 시작").click();
  await p.locator(".ts-confirm").waitFor();
  await assertLayout(p, "replace " + width);
  const confirmation = p.locator(".ts-confirm");
  assert.equal(await confirmation.getByText(/내려받|다운로드/).count(), 0);
  assert.equal(await confirmation.locator("a[download]").count(), 0);
  await confirmation.getByText(/이전 버전에 보관/).waitFor();
  assert.deepEqual(await read(), before);
  await button("돌아가기").click();
  const tryDesign = async () => {
    await button("기존 초안과 비교").click();
    await button("내 내용으로 디자인 보기").waitFor();
    await assertLayout(p, "compare " + width);
    await button("내 내용으로 디자인 보기").click();
    await p.locator(".comparison-actions").waitFor();
    await p.locator(".comparison-pane[data-version=after] .theme-" + design.layout.top).waitFor();
    assert.ok(
      (await p.locator(".comparison-pane[data-version=after] .business-site").textContent()).includes(name),
    );
    await assertLayout(p, "own design " + width);
    assert.deepEqual(await read(), before);
  };
  await tryDesign();
  await p.locator(".comparison-actions").getByRole("button", { name: "취소" }).click();
  await p.locator(".work-canvas .theme-" + before.draft.layout.top).waitFor();
  assert.deepEqual(await saved(p, site.ownerId, "about"), before);
  await p.reload();
  await p.locator('.studio[data-slide="about"]').waitFor();
  assert.deepEqual(await saved(p, site.ownerId, "about"), before);
  await open();
  await button("기존 초안과 비교").click();
  await button("내 내용으로 디자인 보기").click();
  await p.locator(".comparison-actions").waitFor();
  assert.deepEqual(await read(), before);
  await p.locator(".comparison-actions .apply-appearance").click();
  const applied = await saved(p, site.ownerId, "hero");
  assert.deepEqual(applied.draft, {
    ...before.draft,
    layout: design.layout,
    color: design.color,
    gallery: design.gallery,
  });
  await p.locator('.work-history [aria-label="실행 취소"]').click();
  assert.deepEqual((await saved(p, site.ownerId)).draft, before.draft);
  await p.locator('.work-history [aria-label="다시 실행"]').click();
  assert.deepEqual((await saved(p, site.ownerId)).draft, applied.draft);
  await p.reload();
  await p.locator(".work-canvas .theme-" + design.layout.top).waitFor();
  assert.deepEqual((await read()).draft, applied.draft);
}
try {
  const requested = process.argv.slice(2).map(Number);
  for (const size of sizes) {
    if (requested.length && !requested.includes(size[0])) continue;
    const [width] = size;
    const user = identity();
    const context = await contextAt(size);
    const p = await context.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.name));
    try {
      await comparison(p, user, width);
      assert.deepEqual(errors, []);
      console.log("PASS existing design, no export, safe cancellation", width);
    } catch (e) {
      process.exitCode = 1;
      console.error(
        "FAIL comparison",
        width,
        e.name,
        e.message.split("\n")[0].slice(0, 140),
        e.stack
          .split("\n")
          .filter((s) => s.includes("editor-compare"))
          .map((s) => s.split("mjs:")[1]?.split(")")[0]),
      );
      await capture(p, run + "-" + width).catch(() => {});
    } finally {
      await context.close();
      await cleanup(user);
    }
  }
} finally {
  await closeQA();
}
