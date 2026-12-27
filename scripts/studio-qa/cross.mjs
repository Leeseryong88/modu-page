import { browser, pageFor, screen, engine, errors } from "./session.mjs";
import {
  button,
  field,
  action,
  start,
  publish,
  record,
  stored,
  overlook,
  checkNav,
  pageReady,
  widths,
} from "./actions.mjs";
import assert from "node:assert/strict";
const id = "browser-" + engine + "-" + Date.now().toString(36);
const p = await pageFor(390, 844),
  v = await pageFor(390, 844);
let stage = "공개 페이지";
const rows = [],
  checks = [];
const inspect = async (page, phase) => {
  const layout = await overlook(page);
  rows.push({ phase, ...layout });
  assert.equal(layout.extra, 0);
  if (layout.overflow.length > 0) console.log(layout.overflow);
};
try {
  await v.goto("/modu-benchmark");
  await pageReady(v);
  await checkNav(v);
  checks.push("기존 원페이지 공개본의 메뉴와 초점 이동");
  stage = "시작과 로그인";
  await start(p, id, 5);
  stage = "업로드";
  const image = p.locator(".pc-live .pc-visual");
  const oldPhoto = await image.locator("img").getAttribute("src");
  await image.click();
  await p.locator(".photo-tools input").setInputFiles("public/images/examples-expanded/florist-basket.webp");
  await p.waitForFunction((previous) => document.querySelector(".work-canvas .pc-image")?.getAttribute("src") !== previous, oldPhoto);
  await pageReady(p);
  await button(p.locator(".photo-tools"), "완료").click();
  stage = "이름";
  await p.locator(".pc-live .pc-name").click();
  await p.waitForFunction(() => document.activeElement?.dataset?.field === "name");
  await field(p, "name").fill("오후의 정원");
  await button(p,"다음 문구").click();
  await field(p, "tagline").fill("햇살과 꽃이 가득한 작은 공간");
  await button(p,"완료").click();
  await action(p,"글과 사진");
  await p.locator(".cp-select select").selectOption("about");
  await field(p, "about").fill(
    "햇살이 드는 창가에서 꽃을 다듬는 작은 가게입니다. 소중한 날의 이야기를 들려주세요.",
  );
  await stored(p);
  await screen(p, "_cross-" + engine + "-edit");
  await inspect(p, "글과 사진");
  await action(p, "페이지 구성");
  await p.locator("#arrange-services input").first().uncheck();
  await stored(p);
  await p.locator(".sidebar-close").click();
  await button(p, "미리보기").click();
  await inspect(p, "미리보기");
  stage = "공개";
  const site = await publish(p, id);
  assert.equal(site.published.name, "오후의 정원");
  checks.push("모의 로그인, 사진 업로드, 문구 변경·저장, 숨김, 미리보기와 공개");
  await v.goto("/" + id);
  await pageReady(v);
  assert.equal(await v.locator(".pc-live .pc-name").textContent(), site.published.name);
  assert.equal(await v.locator("[data-part=services]").count(), 0);
  assert.equal(await v.locator("head meta[property='og:title']").getAttribute("content"), site.published.name);
  for (const width of widths) {
    stage = width + "px";
    await v.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await pageReady(v);
    await inspect(v, "공개");
    if (width === 390 || width === 1440) await screen(v, "cross-" + engine + "-" + width);
  }
  await checkNav(v);
  checks.push("공개와 편집 제목, 링크 미리보기 제목, 여덟 너비와 PC 메뉴");
  await record("browser-" + engine, { engine, version: browser.version(), checks, rows, errors });
  assert(rows.every((r) => r.overflow.length === 0));
} catch (e) {
  console.log(engine, "failed", stage, (await p.locator("body").innerText()).slice(0, 220));
  await screen(p, "_cross-" + engine + "-fail");
  await screen(v, "_cross-" + engine + "-fail-v");
  throw e;
} finally {
  await browser.close();
}
