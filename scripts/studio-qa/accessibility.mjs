import { browser, pageFor, screen, out, errors as browserErrors } from "./session.mjs";
import { action, button, start, pageReady, chooseDesign, publish } from "./actions.mjs";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const id = "access-" + Date.now().toString(36);
const p = await pageFor(),
  v = await pageFor(390, 844);
const results = {};
async function examine(page, key) {
  if (!(await page.evaluate(() => Boolean(window.axe))))
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  await page.waitForTimeout(120);
  const errors = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
      resultTypes: ["violations"],
    });
    return violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      total: v.nodes.length,
      examples: v.nodes.map((i) => [i.target.join(" "), i.failureSummary]),
    }));
  });
  if (errors.length) console.log(JSON.stringify(errors).slice(0, 900));
  results[key] = errors;
  console.log(key, errors.map((e) => e.id + "(" + e.total + ")").join(", "));
}
try {
  await v.goto("/");
  await v.locator(".mp-intro").waitFor();
  await examine(v, "모바일 홈");
  await v.locator(".mp-intro .mp-cta").click();
  await v.locator(".quick-dialog").waitFor();
  await examine(v, "빠른 시작");
  await start(p, id, 4);
  await p.locator(".guide-trigger").click();
  await p.locator(".studio-guide .sample-review > summary").click();
  await examine(p, "제작 안내와 남은 예시");
  await button(p, "전체 구성 보기").click();
  await p.locator(".map-region").first().waitFor();
  await examine(p, "전체 구성");
  await p.keyboard.press("Escape");
  await p.locator(".map-dialog").waitFor({ state: "detached" });
  await action(p, "디자인");
  await button(p, "디자인 다듬기").click();
  await p.locator(".review-site").first().waitFor();
  await examine(p, "비교 화면");
  await p.keyboard.press("Escape");
  await p.locator(".studio-review").waitFor({ state: "detached" });
  for (const tab of ["글과 사진", "페이지 구성", "디자인", "보관함"]) {
    await action(p, tab);
    await examine(p, tab);
  }
  await button(p, "기존 초안 파일 불러오기").click();
  await p.locator(".draft-files").waitFor();
  await examine(p, "초안 파일 열기");
  await p.keyboard.press("Escape");
  await p.locator(".draft-files").waitFor({ state: "detached" });
  await action(p, "글과 사진");
  await p.locator(".studio-publish").click();
  await examine(p, "공개 설정");
  await p.keyboard.press("Escape");
  await p.locator(".publish-dialog").waitFor({ state: "detached" });
  const themes = ["cinema", "ocean", "studio", "motion", "press", "bloom", "archive", "noir"];
  for (const [i, theme] of themes.entries()) {
    await chooseDesign(p, i);
    await publish(p, id);
    await v.goto("/" + id);
    await pageReady(v);
    await examine(v, theme);
  }
  await p.setViewportSize({ width: 375, height: 812 });
  await p.locator(".work-canvas .pc-name").click();
  await examine(p, "모바일 입력");
  await p.goto("/dashboard/editor?example=florist&guided=1");
  const actions = p.locator(".starter-preview-action");
  await actions.waitFor();
  await examine(p, "기존 사이트에서 디자인 보기");
  await button(actions, "예시로 다시 시작").click();
  await p.getByRole("dialog", { name: "이 예시로 초안을 교체할까요?" }).waitFor();
  await examine(p, "기존 초안 교체 확인");
  await p.keyboard.press("Escape");
  await p.getByRole("dialog", { name: "이 예시로 초안을 교체할까요?" }).waitFor({ state: "detached" });
  assert.deepEqual(browserErrors, []);
  assert.equal(Object.values(results).flat().length, 0);
  await writeFile(out + "/accessibility.json", JSON.stringify(results, null, 2));
} catch (e) {
  await screen(p, "_access-fail");
  throw e;
} finally {
  await browser.close();
}
