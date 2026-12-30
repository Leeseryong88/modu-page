// A cover arrangement must not restyle the menu, other slides or footer.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import {
  assertLayout,
  capture,
  field,
  go,
  openMap,
  publish,
  review,
  saved,
  step,
} from "./editor-actions.mjs";

const user = identity();
const owner = await contextAt([1440, 900]);
const p = await owner.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.name));
const canvas = p.locator(".work-canvas");
const modal = p.locator(".slide-comparison");
const preview = p.locator(".work-bar .button");
const layout = canvas.locator(".slide-layout");
const apply = modal.locator(".apply-appearance");

async function readStyles() {
  await preview.click();
  await p.locator(".studio[data-full-preview]").waitFor();
  await canvas.locator(".fo-header").waitFor();
  const styles = await canvas.locator(".business-site").evaluate(async (root) => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [
      ...root.querySelectorAll(
        ".fo-header, .fo-brand, nav a, [data-part], h2, h3, .fo-photo, .fo-frame, .fo-footer",
      ),
    ]
      .filter((el) => !el.closest('[data-part="hero"]') && el.getClientRects().length)
      .map((el) => {
        const cs = getComputedStyle(el);
        return [
          el.dataset.part || el.classList[0] || el.localName,
          el.offsetWidth,
          cs.display,
          cs.color,
          cs.backgroundColor,
          cs.fontFamily,
          cs.fontSize,
          cs.borderRadius,
          cs.padding,
          cs.textAlign,
          cs.lineHeight,
          cs.letterSpacing,
        ];
      });
  });
  await preview.click();
  await step(p, "hero");
  return styles;
}
let stage = "start";
try {
  const original = await begin(p, { kind: "example", slug: "cafe" }, user);
  const uid = original.ownerId;
  await go(p, "hero", false);
  const before = await readStyles();
  assert.ok(before.length > 12);
  const top = original.draft.layout.top;
  const next = top === "noir" ? "bloom" : "noir";
  stage = "cover";
  await layout.click();
  const choose = modal.locator('[data-preset="' + next + '"]');
  await choose.click();
  const panel = modal.locator('[data-version="after"]');
  assert.equal(await panel.locator("[data-part]").count(), 1);
  await panel.locator(".pc-" + next).waitFor();
  assert.deepEqual((await saved(p, uid)).draft, original.draft);
  await apply.click();
  await canvas.locator(".pc-" + next).waitFor();
  const after = await readStyles();
  const diff = before
    .filter((row, i) => JSON.stringify(row) !== JSON.stringify(after[i]))
    .map((row) => row[0]);
  console.log("Compared", before.length, "non-cover elements, changed", diff.length, diff.slice(0, 8));
  assert.deepEqual(diff, []);
  assert.deepEqual(after, before);
  const edited = (await saved(p, uid, "hero")).draft;
  assert.equal(edited.layout.top, next);
  assert.deepEqual({ ...edited, layout: original.draft.layout }, original.draft);
  stage = "reopen";
  await p.reload();
  await step(p, "hero");
  await canvas.locator(".pc-" + next).waitFor();
  assert.deepEqual(await readStyles(), before);
  await (await openMap(p)).locator(".strip-design").click();
  assert.equal(await modal.locator('[data-preset="' + top + '"]').getAttribute("aria-pressed"), "true");
  await modal.locator('[data-preset="archive"]').click();
  await apply.click();
  await canvas.locator(".theme-archive .pc-archive").waitFor();
  await p.locator('.work-history [aria-label="실행 취소"]').click();
  assert.deepEqual((await saved(p, uid)).draft, edited);
  assert.deepEqual(await readStyles(), before);
  stage = "publish locally";
  await go(p, "contact");
  await field(p, "email", "cover@example.test");
  await go(p, "review");
  for (const name of ["후기 영역 삭제하기", "예시 연락처만 지우기"]) {
    const clear = p.getByRole("button", { name, exact: true });
    if (await clear.count()) await clear.click();
  }
  await review(p);
  const { site } = await publish(p, uid);
  assert.deepEqual(site.published.layout, edited.layout);
  const visitor = await contextAt(sizes[0]);
  try {
    const page = await visitor.newPage();
    page.on("pageerror", (e) => errors.push(e.name));
    await page.goto("/" + site.slug);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.locator(".theme-" + top + " .pc-" + next).waitFor();
      await assertLayout(page, "visitor cover " + width);
    }
  } finally {
    await visitor.close();
  }
  assert.deepEqual(errors, []);
  console.log("PASS independent cover and overall design, restore and publication", sizes.length);
} catch (e) {
  process.exitCode = 1;
  console.error("FAIL cover", stage, e.name, e.message.split("\n")[0].slice(0, 125));
  await capture(p, "cover-only-error").catch(() => {});
} finally {
  await owner.close();
  try {
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
