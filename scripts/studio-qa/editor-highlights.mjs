// Edit the facts band directly, with or without example facts and with no inspector on mobile.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { assertLayout, capture, go, publish, review, saved, step } from "./editor-actions.mjs";

async function check(size) {
  const [width] = size,
    touch = width <= 768,
    user = identity();
  const ctx = await contextAt(size),
    p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  const tap = (el) => (touch ? el.tap() : el.click());
  const canvas = p.locator(".work-canvas");
  const rows = canvas.locator(".fo-highlights > div");
  const add = canvas.getByRole("button", { name: "핵심 정보 추가", exact: true });
  const input = canvas.locator(".canvas-writing textarea");
  const field = async (path, value, enter = true) => {
    await canvas.locator('textarea[data-field="' + path + '"]:focus').waitFor();
    if (!touch) await p.locator('.editor-sidebar [data-linked-field="' + path + '"]').waitFor();
    await input.fill(value);
    assert.equal(await input.inputValue(), value);
    assert.ok(await input.evaluate((node) => node === document.activeElement));
    if (enter) await input.press("Enter");
  };
  let stage = "cover";
  try {
    const slug = [375, 768, 1024, 1920].includes(width) ? "cafe" : "chef";
    const site = await begin(p, { kind: "example", slug }, user);
    const expected = [...(site.draft.highlights ?? [])];
    assert.ok(expected.length < 4);
    await step(p, "hero");
    if (touch && (await p.locator(".sidebar-open").count())) await go(p, "hero", false);
    assert.equal(await rows.count(), expected.length);
    while (expected.length < 4) {
      const i = expected.length;
      stage = "add " + i;
      await add.waitFor();
      if (i) {
        if (!touch) await rows.first().hover();
        await add.locator("span").waitFor();
        await add.scrollIntoViewIfNeeded();
        await assertLayout(p, "facts handle");
        const box = await add.boundingBox();
        const text = await rows.first().locator("dd").boundingBox();
        assert.ok(box.y + box.height <= text.y, "handle overlaps a fact");
        assert.ok(box.width >= 43 && box.height >= 43, "tap target too small");
        if (i === 3) await capture(p, "facts-add-" + width);
      }
      await tap(add);
      const value = ["서울", "10년", "주말", "90분"][i],
        label = ["활동 지역", "경력", "토요일 운영", "수업 시간"][i];
      stage = "type " + i;
      const path = "highlights." + i + ".";
      await field(path + "value", value, i !== 1);
      if (i === 1) await input.press("Tab");
      if (i === 3) await capture(p, "facts-type-" + width);
      await field(path + "label", label);
      expected.push({ value, label });
      assert.equal(await rows.count(), i + 1);
      assert.deepEqual(
        await rows.locator("dd").allTextContents(),
        expected.map((row) => row.value),
      );
      assert.deepEqual(
        await rows.locator("dt").allTextContents(),
        expected.map((row) => row.label),
      );
    }
    assert.equal(await add.count(), 0);
    stage = "edit & undo";
    await tap(rows.last().locator("dd"));
    await field("highlights.3.value", "120분");
    await tap(p.locator('.work-history [aria-label="실행 취소"]'));
    assert.equal(await rows.last().locator("dd").textContent(), "90분");
    await tap(p.locator('.work-history [aria-label="다시 실행"]'));
    expected[3].value = "120분";
    assert.equal(await rows.last().locator("dd").textContent(), "120분");
    await assertLayout(p, "facts");
    stage = "save, reopen";
    const { draft } = await saved(p, site.ownerId, "hero");
    assert.deepEqual(draft.highlights, expected);
    assert.deepEqual(draft.projects, site.draft.projects);
    await p.reload({ waitUntil: "domcontentloaded" });
    await step(p, "hero");
    assert.equal(await rows.count(), 4);
    assert.equal(await add.count(), 0);
    stage = "preview, publish";
    await p.locator(".work-bar .button").click();
    await p.locator(".studio[data-full-preview]").waitFor();
    assert.equal(await canvas.locator(".slide-add-highlight,.slide-highlights,.slide-add-item").count(), 0);
    await p.locator(".work-bar .button").click();
    await go(p, "review");
    await review(p);
    const { live } = await publish(p, site.ownerId);
    assert.deepEqual(live.content.highlights, expected);
    const visitor = await ctx.newPage();
    await visitor.goto("/" + live.slug);
    await visitor.locator(".fo-highlights").waitFor();
    assert.equal(await visitor.locator(".slide-add-highlight,.slide-highlights,.slide-add-item").count(), 0);
    assert.deepEqual(
      await visitor.locator(".fo-highlights dd").allTextContents(),
      expected.map((x) => x.value),
    );
    assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(errors, []);
    console.log(
      "PASS highlights",
      width,
      slug,
      "inline add, description, max, undo, redo, reload, preview, visitor",
    );
  } catch (e) {
    console.error(
      "FAIL highlights",
      width,
      stage,
      e.message.slice(0, 300),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-4),
      errors,
    );
    await capture(p, "facts-fail-" + width).catch(() => {});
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
