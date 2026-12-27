import { browser, pageFor, screen, login } from "./session.mjs";
import { field, button, record, action, pageReady, overlook, widths, waitVisiblePhotos } from "./actions.mjs";
import assert from "node:assert/strict";

const rows = [],
  checks = [];
const p = await pageFor(390, 844);
const id = "guided-" + Date.now().toString(36);
const name = "담담 작업실",
  hero = p.locator(".work-canvas .pc-name");
let stage = "홈";
const close = async () => {
  if (await p.locator(".writing-tools").isVisible()) await button(p.locator(".writing-tools"), "완료").click();
  if (await p.locator(".sidebar-close").isVisible()) await p.locator(".sidebar-close").click();
};
async function metrics(key) {
  await p.waitForTimeout(130);
  const m = await overlook(p);
  const sizes = await p.evaluate(() => {
    const outside = [];
    for (const el of document.querySelectorAll(
      ".studio-publish,.studio-share,.studio-save,.work-bar button,.sidebar-tabs button,.sidebar-close,.work-canvas,.quick-dialog,.quick-dialog input,.quick-dialog [type=submit],.mp-intro .mp-cta,.work-canvas .pc-copy",
    )) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (
        r.x < -1 ||
        r.right > innerWidth + 1 ||
        (el.matches(
          ".studio-publish,.studio-share,.studio-save,.work-bar button,.sidebar-tabs button,.sidebar-close",
        ) &&
          (r.top < -1 || r.bottom > innerHeight + 1))
      )
        outside.push([el.className, Math.round(r.x), Math.round(r.right), Math.round(r.bottom)]);
    }
    const c = document.querySelector(".work-canvas");
    const tools = c?.querySelector(".fo-section-hero .canvas-tools");
    const collisions = [];
    if (tools && tools.clientWidth && Number(getComputedStyle(tools).opacity) > 0) {
      const t = tools.getBoundingClientRect();
      for (const el of c.querySelectorAll(".pc-role,.pc-name,.pc-tagline,.pc-more > *")) {
        const range = document.createRange();
        range.selectNodeContents(el);
        if (
          [...range.getClientRects()].some(
            (r) => r.width > 0 && r.left < t.right && r.right > t.left && r.top < t.bottom + 3 && r.bottom > t.top,
          )
        )
          collisions.push(el.className);
      }
    }
    const focused = document.activeElement;
    const sheet = focused?.closest(".sidebar-open .sidebar-body");
    if (innerWidth <= 900 && sheet && focused?.matches("input[data-field],textarea[data-field]")) {
      const r = focused.getBoundingClientRect();
      const top = sheet.querySelector(".sidebar-heading").getBoundingClientRect().bottom;
      const bottom = sheet.getBoundingClientRect().bottom;
      if (r.bottom > bottom + 1 || r.top < top - 1) collisions.push(focused.dataset.field);
    }
    return { outside, collisions, canvas: c && [c.clientWidth, c.clientHeight, c.scrollWidth - c.clientWidth] };
  });
  rows.push({ key, ...m, ...sizes });
}
try {
  await p.goto("/");
  await p.locator(".mp-designs button").nth(4).click();
  await p.locator(".mp-intro .mp-cta").click();
  const form = p.locator(".quick-dialog form");
  await form.locator("input").nth(0).fill(name);
  await form.locator("input").nth(1).fill("도예가 & Ceramic artist");
  await form.locator("input").nth(2).fill("흙으로 만든 작고 소중한 생활 도구");
  assert.equal(await p.locator(".quick-art .pc-name").first().textContent(), name);
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: w === 320 ? 620 : w < 600 ? 740 : 900 });
    await metrics("시작 미리보기");
    if (w === 390 || w === 1440) await screen(p, "after-quick-" + w);
    else await screen(p, "_quick-" + w);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await form.locator("button[type=submit]").click();
  await p.locator(".google-auth-button").waitFor();
  await login(p, null, id);
  stage = "로그인 이어서 시작";
  await pageReady(p);
  await p.locator(".starter-preview-action button").click();
  await hero.waitFor();
  await pageReady(p);
  assert.equal(await hero.textContent(), name);
  await action(p, "글과 사진");
  assert.equal(await field(p, "industry").inputValue(), "기타");
  assert.equal(await field(p, "specialty").inputValue(), "도예가 & Ceramic artist");
  await close();
  checks.push("첫 화면 → 내 소개 미리보기 → 모의 Google 로그인 → 같은 제목으로 시작");
  for (const w of widths) {
    stage = w + "px";
    await p.setViewportSize({
      width: w,
      height: w === 320 ? 620 : w <= 430 ? 812 : w === 768 ? 1024 : w === 1024 ? 768 : w === 1920 ? 1080 : 900,
    });
    await close();
    await waitVisiblePhotos(p);
    await metrics("편집기");
    await screen(p, "_editor-" + w);
    await hero.click();
    await p.waitForFunction(() => document.activeElement?.dataset?.field === "name");
    assert.equal(await field(p, "name").inputValue(), name);
    await metrics("제목 입력");
    assert.equal(await field(p,"tagline").isVisible(),false);
    await button(p, "다음 문구").click();
    await field(p, "tagline").focus();
    await metrics("한 줄 소개 입력");
    if (w < 600) {
      const reduced = await p.evaluate(async () => {
        const height = innerHeight - 280;
        Object.defineProperty(visualViewport, "height", { configurable: true, value: height });
        visualViewport.dispatchEvent(new Event("resize"));
        await new Promise((resolve) => setTimeout(resolve, 220));
        const r = document.activeElement.getBoundingClientRect();
        const result = {
          keyboard: document.querySelector(".studio").hasAttribute("data-keyboard"),
          height,
          top: Math.round(r.y),
          bottom: Math.round(r.bottom),
        };
        delete visualViewport.height;
        visualViewport.dispatchEvent(new Event("resize"));
        return result;
      });
      rows.push({ key: "가상 뷰포트 높이 모사", width: w, ...reduced });
      await p.waitForTimeout(200);
    }
    await button(p, "이전 문구").click();
    assert.equal(await field(p, "name").inputValue(), name);
    await close();
    await action(p, "페이지 구성");
    await metrics("페이지 구성");
    await action(p, "디자인");
    await metrics("디자인");
    await action(p, "보관함");
    await metrics("사진");
    await action(p, "글과 사진");
    await close();
    if (w >= 1024) {
      for (const [mode, limit] of [
        ["태블릿", 768],
        ["모바일", 440],
        ["데스크톱", w],
      ]) {
        await button(p, mode + " 화면").click();
        await p.waitForTimeout(250);
        assert((await p.locator(".work-canvas").boundingBox()).width <= limit + 1);
      }
    }
    await button(p, "미리보기").click();
    await metrics("전체 보기");
    await button(p, "편집으로 돌아가기").click();
    await p.locator(".studio-share").click();
    await p.locator(".work-sharing").waitFor();
    await metrics("공유 설정");
    await action(p, "글과 사진");
    await close();
  }
  const issues = rows.filter(
    (i) =>
      i.extra > 1 ||
      i.outside?.length ||
      i.collisions?.length ||
      i.overflow?.length ||
      i.canvas?.[2] > 1 ||
      i.keyboard === false ||
      i.bottom > i.height + 1 ||
      i.top < 0,
  );
  checks.push("표지 선택, 입력, 구성, 디자인, 보관함, 전체 보기, 공유 설정과 PC 기기별 전환");
  console.log("issues", JSON.stringify(issues).slice(0, 2500));
  await record("responsive-editor", { checks, issues, rows });
  assert.deepEqual(issues, []);
} catch (e) {
  console.log("failed", stage, (await p.locator("body").innerText()).slice(0, 180));
  await screen(p, "_responsive-fail");
  throw e;
} finally {
  await browser.close();
}
