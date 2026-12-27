import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { browser, pageFor, screen, engine } from "./session.mjs";
import { start, field, stored, publish, record, overlook, button } from "./actions.mjs";

const mobile = process.argv.includes("mobile");
const width = mobile ? 390 : 1440;
const p = await pageFor(width, mobile ? 844 : 900);
const id = "name-" + Date.now().toString(36);
const review = p.locator(".publish-dialog .sample-review");
const changes = [
  ["모로의 하루", "headings.projectsTitle", "느리게 흐르는 오후"],
  ["거리에서 바라본 모로커피.", "projects.10.description", "저녁의 온유 커피."],
  ["모로의 아침", "headings.aboutTitle", "아침의 온유 커피"],
  ["모로커피입니다.", "about", "오전에는 창가에, 저녁에는 긴 테이블에 햇빛이 듭니다."],
];
const counts = [], widths = [];
let axe = null;
const editDone = async () => {
  if (await p.locator(".writing-tools").isVisible()) await button(p, "완료").click();
  if (await p.locator(".sidebar-close").isVisible()) await p.locator(".sidebar-close").click();
  await stored(p);
};
try {
  await start(p, id, 4, undefined, "/dashboard/editor?example=cafe&guided=1");
  await p.locator(".work-canvas .pc-name").click();
  await field(p, "name").fill("온유 커피");
  await editDone();
  await p.locator(".guide-trigger").click();
  await p.locator(".sample-review > summary").click();
  assert.equal(await p.locator(".sample-review mark").count(), 4);
  await p.keyboard.press("Escape");
  for (const [i, [old, key, value]] of changes.entries()) {
    await p.locator(".studio-publish").click();
    await review.locator(":scope > summary").click();
    const n = await review.locator("mark").count();
    assert.equal(n, changes.length - i);
    counts.push(n);
    assert.equal(await button(review, "이름 " + n).getAttribute("aria-pressed"), "true");
    if (!i) {
      for (const w of mobile ? [320, 375, 390, 430, 768, 390] : [1024, 1920, 1440]) {
        await p.setViewportSize({ width: w, height: mobile ? 844 : 900 });
        await review.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        assert.equal(await review.locator(".sample-scroll").evaluate((el) =>
          el.scrollHeight > el.clientHeight + 1), false);
        assert((await review.innerText()).includes(changes[1][0]));
        const visible = await review.locator("mark").evaluateAll((names) => names.every((name) => {
          const row = name.closest("button").getBoundingClientRect();
          const item = name.getBoundingClientRect();
          return item.width > 0 && item.left >= row.left - 1 && item.right <= row.right + 1 &&
            item.top >= row.top - 1 && item.bottom <= row.bottom + 1;
        }));
        assert(visible, "Each highlighted name must fit its button at width " + w);
        assert.equal((await overlook(p)).extra, 0);
        const spill = await review.evaluate((el) =>
          [...el.querySelectorAll("summary,.sample-filter,.sample-filter button")].filter(
            (e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1,
          ).length,
        );
        assert.equal(spill, 0);
        widths.push(w);
      }
      await screen(p, "sample-names-" + engine + "-" + width);
      if (engine === "msedge") {
        const require = createRequire(import.meta.url);
        await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
        axe = await p.evaluate(async () => {
          const { violations } = await window.axe.run(document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
            resultTypes: ["violations"],
          });
          return violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]);
        });
        assert.deepEqual(axe, []);
      }
      await button(review, "전체").click();
      assert(await review.locator("img").count() > 0);
      await button(review, "이름 " + n).click();
    }
    // Long text shows just the context around the name. Check the complete value in the editor.
    await review.locator(".sample-scroll button").filter({ hasText: old }).click();
    await p.waitForFunction((path) => document.activeElement?.dataset.field === path, key);
    const input = field(p, key);
    assert((await input.inputValue()).includes(old));
    await input.fill(value);
    await editDone();
  }
  await p.locator(".studio-publish").click();
  await review.locator(":scope > summary").click();
  assert.equal(await review.locator("mark").count(), 0);
  assert.equal(await review.getByRole("button", { name: /^이름 \d+/ }).count(), 0);
  await p.locator(".publish-dialog .dialog-close").click();
  const site = await publish(p, id);
  assert.equal(site.published.name, "온유 커피");
  assert.equal(site.published.headings.projectsTitle, changes[0][2]);
  assert.equal(site.published.projects[10].description, changes[1][2]);
  assert.equal(site.published.headings.aboutTitle, changes[2][2]);
  assert.equal(site.published.about, changes[3][2]);
  assert(!JSON.stringify(site.published).includes("모로"));
  await record("sample-names-" + engine + "-" + width, {
    counts: [...counts, 0], fields: changes.map((r) => r[1]), widths, published: true, axe,
  });
} catch (e) {
  await screen(p, "_name-check-" + width);
  throw e;
} finally {
  await browser.close();
}
