// A complete, unchanged example can be published with one acknowledgement.
// These checks use only the local emulator and never count as creation runs.
import assert from "node:assert/strict";
import { begin, contextAt, identity, sizes, cleanup, closeQA, db, base } from "./editor-fixtures.mjs";
import {
  assertLayout,
  capture,
  closeReview,
  exampleDetails,
  field,
  go,
  saved,
  step,
  review,
} from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size,
    ctx = await contextAt(size),
    user = identity();
  const p = await ctx.newPage();
  const errors = [];
  const slug = [320, 375, 768, 1440].includes(width) ? "moving" : "trainer";
  const tap = (el) => (width <= 768 ? el.tap() : el.click());
  const modal = p.getByRole("dialog", { name: "공개 전 최종 확인" });
  const accept = modal.getByRole("checkbox");
  const submit = modal.locator(".gs-next");
  let stepName = "start";
  p.on("pageerror", (e) => errors.push(e.name));
  try {
    const first = await begin(p, { kind: "example", slug }, user);
    const { ownerId: uid } = first;
    if (width === 768) await field(p, "tagline", "");
    stepName = "top publish";
    await tap(p.locator(".studio-publish"));
    await modal.waitFor();
    await step(p, "review");
    await saved(p, uid, "review");
    await submit.filter({ hasText: "현재 상태로 공개하기" }).waitFor();
    assert.ok(await submit.isDisabled());
    assert.equal(await accept.count(), 1);
    assert.equal(await modal.locator(".gs-check[open]").count(), 0);
    assert.equal(await p.locator(".editor-sidebar .gs-review,.slide-final").count(), 0);
    assert.ok((await modal.boundingBox()).width >= Math.min(width * 0.9, 840));
    if (width === 768) assert.ok(await modal.locator(".gs-suggestions").count());
    await assertLayout(p, "as-is review");
    if ([320, 390, 768, 1440].includes(width)) await capture(p, "publish-modal-" + width);
    if ([390, 1440].includes(width))
      assert.deepEqual(await accessibilityIssues(p), [], "modal accessibility");
    stepName = "back and optional details";
    await closeReview(p);
    await step(p, "hero");
    await go(p, "review");
    const details = await exampleDetails(p);
    await details.locator(".gs-item").first().waitFor();
    assert.equal(await details.locator("input").count(), 0);
    if (width === 1440) {
      await capture(p, "publish-open-" + width);
      assert.deepEqual(await accessibilityIssues(p), [], "expanded details");
    }
    await tap(details.locator("summary"));
    if (width === 390) {
      // A new edit invalidates the prior approval, even when the same item is unchanged.
      await review(p);
      await closeReview(p);
      await field(p, "tagline", first.draft.tagline + " 오늘");
      await go(p, "review");
      assert.ok(!(await accept.isChecked()));
      assert.ok(await submit.isDisabled());
      await closeReview(p);
      await field(p, "tagline", first.draft.tagline);
      await go(p, "review");
    }
    stepName = "one check";
    const before = await saved(p, uid, "review");
    await review(p);
    await saved(p, uid, "review");
    assert.ok(await submit.isEnabled());
    assert.deepEqual((await db.doc("sites/" + uid).get()).data().draft, before.draft);
    for (const name of ["방문자 화면으로 확인", "이전 버전 보기"]) {
      assert.equal(await modal.getByRole("button", { name }).count(), 0);
    }
    await closeReview(p);
    await tap(p.locator(".work-bar .button"));
    await p.locator(".studio[data-full-preview]").waitFor();
    await tap(p.locator(".work-bar .button"));
    await tap(p.locator(".studio-publish"));
    await modal.waitFor();
    assert.ok(await accept.isChecked());
    if (width === 320) {
      await accept.uncheck();
      assert.ok(await submit.isDisabled());
      await accept.check();
    }
    await saved(p, uid, "review");
    stepName = "publish current content";
    const [result] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site/publish"),
      tap(submit),
    ]);
    assert.equal(result.status(), 200);
    assert.equal(result.request().postDataJSON().publishAsIs, true);
    const published = await result.json();
    await p.locator(".publication-result").waitFor();
    assert.deepEqual(published.draft, before.draft);
    if (width !== 768) assert.deepEqual(published.draft, first.draft);
    assert.deepEqual(published.published, before.draft);
    const live = (await db.doc("publicSites/" + published.slug).get()).data();
    assert.equal(live.ownerId, uid);
    assert.ok(!live.guide && !live.exampleOrigin && !live.draft);
    assert.ok(live.exampleFields?.length);
    assert.ok(live.exampleFields.every((key) => !key.includes("|") && !key.includes("@")));
    stepName = "visitor";
    const visitor = await contextAt(size);
    try {
      const v = await visitor.newPage();
      await v.goto("/" + published.slug);
      const root = v.locator(".business-site");
      await root.waitFor();
      assert.ok((await root.textContent()).includes(before.draft.name));
      if (slug === "moving") {
        assert.ok(before.draft.phone && before.draft.kakao);
        assert.equal(await v.locator('a[href^="tel:"],a[href*="pf.kakao.com/example"]').count(), 0);
        assert.equal(
          await v
            .locator("a")
            .evaluateAll((links, url) => links.filter((a) => a.href === url).length, before.draft.kakao),
          0,
        );
        assert.equal(await v.locator(".public-mobile-contact").count(), 0);
      } else {
        assert.ok(before.draft.reviews?.length);
        assert.ok((await root.textContent()).includes("예시 후기 · " + before.draft.reviews[0].quote));
      }
      await assertLayout(v, "visitor as-is");
    } finally {
      await visitor.close();
    }
    assert.deepEqual(errors, []);
    console.log("PASS as-is", width, slug, "one acknowledgement, draft preserved, visitor checked");
  } catch (e) {
    console.error(
      "FAIL as-is",
      width,
      stepName,
      e.message.slice(0, 600),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
    );
    await capture(p, "publish-modal-fail-" + width).catch(() => {});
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
