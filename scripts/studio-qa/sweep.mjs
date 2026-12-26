import { browser, pageFor, screen, login } from "./session.mjs";
import { field, record, publish, chooseDesign, overlook, waitVisiblePhotos } from "./actions.mjs";
import assert from "node:assert/strict";
const p = await pageFor(),
  v = await pageFor(320, 744);
const themes = ["cinema", "ocean", "studio", "motion", "press", "bloom", "archive", "noir"];
const id = "noseed-" + Date.now().toString(36),
  rows = [],
  issues = [];
try {
  await login(p, "/dashboard/editor", id);
  await p.locator(".start-empty").click();
  const name = "주문제작공방Studio123456789012345678".slice(0, 30);
  await field(p, "name").fill(name);
  await field(p, "tagline").fill("우리들의공간에서만드는작품".repeat(7).slice(0, 80));
  await field(p, "specialty").fill("CustomDesign2027주문제작".repeat(3).slice(0, 60));
  await field(p, "industry").selectOption("기타");
  await p.getByLabel("사진 없이 글로 시작하기").check();
  await p.locator(".cp-select select").selectOption("about");
  await field(p, "about").fill("짧은 소개입니다.");
  await p.locator(".section-layout>summary").click();
  await p.getByRole("button", { name: "사진 배경", exact: true }).click();
  await p.getByRole("button", { name: "어두운 색", exact: true }).click();
  for (const [i, theme] of themes.entries()) {
    await chooseDesign(p, i);
    const data = await publish(p, id);
    assert.equal(data.published.name, name);
    assert.equal(data.published.aboutLayout, "backdrop");
    await v.goto("/" + id);
    await v.locator(".fo-page").waitFor();
    for (const width of [320, 768, 1440]) {
      await v.setViewportSize({ width, height: width < 500 ? 844 : 900 });
      await waitVisiblePhotos(v);
      const layout = await overlook(v);
      const result = await v.evaluate(() => {
        const missed = [];
        for (const el of document.querySelectorAll(".pc-name,.pc-role,.pc-tagline,.pc-more a,.fo-bio")) {
          const b = el.getBoundingClientRect(),
            box = el.closest(".fo-block").getBoundingClientRect();
          if (
            b.width < 2 ||
            b.height < 2 ||
            b.x < box.x - 1 ||
            b.right > box.right + 1 ||
            b.y < box.y - 1 ||
            b.bottom > box.bottom + 1
          )
            missed.push(el.className);
        }
        const style = getComputedStyle(document.querySelector(".fo-bio"));
        return { missed, text: style.color };
      });
      const row = { theme, ...layout, ...result };
      rows.push(row);
      if (layout.extra || layout.overflow.length || result.missed.length) issues.push(row);
      assert.equal(await v.locator(".fo-page img").count(), 0);
      await screen(v, "_text-" + theme + width);
    }
  }
  await record("no-photo", { rows, issues });
  assert.deepEqual(issues, []);
} catch (e) {
  await screen(p, "_sweep-fail");
  await screen(v, "_sweep-fail-v");
  throw e;
} finally {
  await browser.close();
}
