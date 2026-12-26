import assert from "node:assert/strict";
import { browser, pageFor, screen, engine } from "./session.mjs";
import { start, button, field, stored, publish, record, pageReady, overlook } from "./actions.mjs";

const mobile = process.argv.includes("mobile"),
  w = mobile ? 390 : 1440,
  h = mobile ? 844 : 900;
const p = await pageFor(w, h);
const id = "pair-" + Date.now().toString(36);
const checks = [];
const caption = "오늘의 공간을 만드는 과정과 이전 모습을 사진으로 확인하세요.";
const picker = p.locator(".comparison-picker");
const row = (i) => p.locator("details.cp-row").nth(i);
async function open(i) {
  if (!(await row(i).evaluate((el) => el.open))) await row(i).locator("summary").click();
}
try {
  await start(p, id, 6, undefined, "/dashboard/editor?example=photographer&guided=1");
  await p.locator(".work-canvas .pc-name").click();
  if (mobile) await button(p, "영역 전체").click();
  await p.locator(".cp-select select").selectOption("projects");
  await open(0);
  const n = await p.locator("details.cp-row").count();
  assert(n > 2);
  await field(p, "projects.0.story").fill(caption);
  await field(p, "projects.0.beforeId").click();
  await picker.waitFor();
  assert.equal(await picker.locator("img").count(), n - 1);
  assert.equal((await overlook(p)).extra, 0);
  await screen(p, "pair-choose-" + w);
  await picker.locator("button[aria-pressed]").first().click();
  await picker.waitFor({ state: "detached" });
  assert.equal(await field(p, "projects.0.beforeId").locator("img").count(), 1);
  await stored(p);
  await button(p, "1번째 항목 아래로").click();
  await stored(p);
  await open(1);
  assert.equal(await field(p, "projects.1.beforeId").locator("img").count(), 1);
  checks.push("choose and reorder");
  await open(0);
  p.once("dialog", (d) => d.accept());
  await button(p, "1번째 항목 삭제").click();
  await stored(p);
  await open(0);
  assert.equal(await field(p, "projects.0.beforeId").locator("img").count(), 0);
  await button(p, "실행 취소").click();
  await stored(p);
  await open(1);
  assert.equal(await field(p, "projects.1.beforeId").locator("img").count(), 1);
  checks.push("remove reference and undo");
  if (await p.locator(".sidebar-close").isVisible()) await p.locator(".sidebar-close").click();
  const result = await publish(p, id);
  const projects = result.published.projects;
  assert.equal(projects[1].beforeId, projects[0].id);
  assert.equal(projects[1].story, caption);
  const visitor = await pageFor(w, h);
  await visitor.goto("/" + id);
  await pageReady(visitor);
  await visitor
    .locator(".fo-frame")
    .filter({ has: visitor.locator(".fo-pair-label") })
    .first()
    .click();
  const box = visitor.locator(".lightbox");
  const range = box.locator("input[type=range]");
  assert.equal(await range.inputValue(), "50");
  assert.equal(await box.locator(".fo-project-story").textContent(), caption);
  await range.focus();
  await visitor.keyboard.press("ArrowRight");
  assert.equal(await range.inputValue(), "51");
  for (const [name, value] of [
    ["변경 전", "100"],
    ["변경 후", "0"],
    ["비교", "50"],
  ]) {
    await button(box, name).click();
    assert.equal(await range.inputValue(), value);
  }
  assert.equal((await overlook(visitor)).extra, 0);
  await screen(visitor, "pair-public-" + w);
  await box.locator(".fo-request").click();
  await box.waitFor({ state: "detached" });
  const inquiry = visitor.locator(".inquiry-form");
  assert((await inquiry.locator("textarea").inputValue()).includes(projects[1].title));
  assert(await inquiry.locator(".fo-inquiry-hint").isVisible());
  checks.push("published story, keyboard slider, labelled controls, inquiry and hint");
  await record("pair-" + w + "-" + engine, { checks });
} catch (e) {
  console.log(checks);
  await screen(p, "_pair-fail-" + w);
  throw e;
} finally {
  await browser.close();
}
