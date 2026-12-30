// Verify real, current slide previews without leaving the publication dialog.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { assertLayout, capture, closeReview, field, go, saved, step } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size;
  const ctx = await contextAt(size),
    user = identity(),
    p = await ctx.newPage();
  const touch = width <= 768;
  const select = (el) => (touch ? el.tap() : el.click());
  const modal = p.locator(".publication-dialog");
  const list = modal.locator(".review-list");
  const location = modal.locator(".sample-location");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  let at = "choose",
    count = 0;
  const slug =
    width === 375 || width === 1024 ? "moving" : width === 390 || width === 768 ? "trainer" : "chef";
  async function expand(item) {
    for (const node of [list, item.locator("xpath=ancestor::details[1]")]) {
      if (!(await node.evaluate((el) => el.open))) await select(node.locator(":scope > summary"));
    }
  }
  try {
    const site = await begin(p, { kind: "example", slug }, user);
    const name = "내 홈페이지 " + width;
    await go(p, "menu");
    await field(p, "name", name);
    await go(p, "review");
    const original = await saved(p, site.ownerId, "review");
    assert.equal(await modal.getByRole("button", { name: /방문자 화면으로 확인|이전 버전 보기/ }).count(), 0);
    const all = await list
      .locator("[data-sample-field]")
      .evaluateAll((nodes) => nodes.map((el) => [el.dataset.sampleSlide, el.dataset.sampleField]));
    assert.ok(all.length > 6);
    const kinds = new Set();
    const samples = all.filter(([part, path]) => {
      const kind = path.split(".")[0];
      if (width === 1440) return true;
      if (
        path === "tagline" ||
        path === "hero" ||
        path === "projects.2.title" ||
        path === "reviews.1.quote" ||
        path === "faq.1.answer"
      )
        return true;
      if (kinds.has(kind)) return false;
      kinds.add(kind);
      return true;
    });
    for (const [part, path] of samples) {
      at = part + "/" + path;
      const item = list.locator('[data-sample-slide="' + part + '"][data-sample-field="' + path + '"]');
      await expand(item);
      const toggle = item.locator(".gs-item button");
      await select(toggle);
      await item.locator(".sample-location").waitFor();
      assert.equal(await location.count(), 1);
      const details = await location.evaluate((node) => {
        const box = node.querySelector(".sample-window");
        const rect = box.getBoundingClientRect(),
          mark = box.querySelector(".sample-marker").getBoundingClientRect();
        return {
          found: box.dataset.located,
          visible:
            mark.width > 0 &&
            mark.height > 0 &&
            mark.top >= rect.top - 1 &&
            mark.bottom <= rect.bottom + 1 &&
            mark.left >= rect.left - 1 &&
            mark.right <= rect.right + 1,
          locked: box.inert,
          area: box.querySelector("[data-part]")?.dataset.part,
          fields: [...box.querySelectorAll("[data-path]")].map((el) => el.dataset.path).slice(0, 12),
        };
      });
      assert.ok(details.locked);
      assert.ok(details.found === "field" && details.visible, at + " " + JSON.stringify(details));
      if (!["logo", "region", "name"].includes(path) && !path.startsWith("sharing."))
        assert.equal(details.area, part);
      if (path === "hero" || path === "reviews.1.quote" || path === "projects.2.title") {
        await capture(p, "location-" + path.split(".")[0] + "-" + width);
        if (width === 1440 && path === "hero")
          assert.deepEqual(await accessibilityIssues(p), [], "location accessibility");
      }
      if (path === "tagline" && !site.draft.heroTitle)
        assert.ok((await location.textContent()).includes(name), "live name");
      await assertLayout(p, "location " + at);
      count++;
    }
    at = "back to draft";
    assert.equal(
      (await saved(p, site.ownerId, "review")).revision,
      original.revision,
      "viewing a location must not modify the draft",
    );
    const line = list.locator('[data-sample-field="tagline"]').first();
    await expand(line);
    if (!(await line.locator(".sample-location").count())) await select(line.locator(".gs-item button"));
    await select(location.getByRole("button", { name: "이 항목 수정하기" }));
    await modal.waitFor({ state: "detached" });
    await step(p, "hero");
    await field(p, "tagline", "내가 직접 수정한 문장");
    await go(p, "review");
    assert.equal(await list.locator('[data-sample-field="tagline"]').count(), 0);
    assert.equal((await saved(p, site.ownerId, "review")).draft.tagline, "내가 직접 수정한 문장");
    await closeReview(p);
    assert.deepEqual(errors, []);
    console.log("PASS sample location", width, slug, count, "highlights, unchanged draft, edit & save");
  } catch (e) {
    console.error(
      "FAIL sample location",
      width,
      slug,
      at,
      count,
      e.message.slice(0, 320),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-4),
      errors,
    );
    await capture(p, "location-fail-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const choice = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!choice.length || choice.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
