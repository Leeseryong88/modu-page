import assert from "node:assert/strict";
import {
  auth,
  authenticate,
  catalog,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
} from "./editor-fixtures.mjs";
import { capture, saved, step } from "./editor-actions.mjs";
import { record, pageReady, waitVisiblePhotos } from "./actions.mjs";

const desktop = await contextAt([1440, 900]);
const mobile = await contextAt([390, 844]);
const p = await desktop.newPage();
const user = identity();
const current = (page) => page.locator('.mp-scene[data-pos="0"]:visible,.mx-hero:visible');
const selected = (page) => page.locator(".mp-designs [aria-pressed=true]");
const focused = (item) => item.evaluate((el) => document.activeElement === el);
const checks = [];
try {
  await p.goto("/");
  await p.waitForLoadState("networkidle");
  const account = p.locator(".modu-account");
  assert.equal(await account.locator('a[href="/login"]').count(), 1);
  assert.doesNotMatch(await account.innerText(), /시작하기/);
  const examples = ["chef", "diver", "director", "trainer", "cafe", "florist", "photographer", "interior"];
  const choices = p.locator(".mp-designs button");
  assert.equal(await choices.count(), 8);
  const names = await choices.allTextContents();
  await current(p).focus();
  for (let i = 1; i <= 8; i++) {
    await p.keyboard.press("ArrowRight");
    await choices
      .nth(i % 8)
      .and(selected(p))
      .waitFor();
    assert(await focused(current(p)), "The active cover must keep focus at " + names[i % 8]);
  }
  await p.keyboard.press("ArrowLeft");
  await choices.last().and(selected(p)).waitFor();
  assert(await focused(current(p)));
  await p.keyboard.press("Enter");
  const modal = p.locator(".site-example-dialog");
  await modal.waitFor();
  await pageReady(p);
  await p.keyboard.press("Escape");
  await modal.waitFor({ state: "detached" });
  assert(await focused(current(p)), "Return to the same template on close");
  await choices.last().focus();
  await p.keyboard.press("ArrowRight");
  await choices.first().and(selected(p)).waitFor();
  assert(await focused(choices.first()), "Selected design is the next keyboard action");
  checks.push("키보드로 표지 8종을 순환하며 초점 유지, 전체 보기와 닫기, 디자인 이름으로 이동");
  for (let i = 0; i < 8; i++) {
    await choices.nth(i).click();
    await waitVisiblePhotos(p);
    const title = await current(p).locator(".pc-name").textContent();
    await current(p).click();
    await pageReady(p);
    assert.equal(await modal.locator(".pc-name").textContent(), title);
    assert.equal(await modal.locator(".fo-page").getAttribute("data-tabs"), "false");
    const footer = modal.locator(".site-example-dialog-footer");
    assert.equal(await footer.locator("[data-guide]").count(), 2);
    await footer.locator('[data-guide="example"]').click();
    await p.waitForURL((url) => url.pathname === "/login");
    assert.equal(
      new URL(p.url()).searchParams.get("next"),
      "/dashboard/editor?example=" + examples[i] + "&guided=1&start=example",
    );
    assert.equal(await p.locator(".creation-guide,.quick-dialog").count(), 0);
    await p.goBack();
    await choices.first().waitFor();
  }
  checks.push("예시 8개를 볼 수 있고 작성 시 로그인부터 요청하며 선택한 예시를 유지");
  const phone = await mobile.newPage();
  await phone.goto("/");
  await phone.waitForLoadState("networkidle");
  const trigger = phone.locator(".modu-burger");
  for (const width of [320, 375, 430, 768, 390]) {
    await phone.setViewportSize({ width, height: 844 });
    const rect = await trigger.boundingBox();
    assert(rect.width >= 44 && rect.height >= 44 && rect.x + rect.width <= width);
    await trigger.tap();
    await phone.locator("#modu-menu a:focus").first().waitFor();
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    await phone.keyboard.press("Escape");
    await phone.locator(".modu-burger:focus").waitFor();
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  }
  await trigger.tap();
  await phone.locator('#modu-menu a[href="/#faq"]').tap();
  await phone.waitForURL("**/#faq");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  const faq = phone.locator("#faq details").filter({ hasText: "쇼핑몰을 만들거나" });
  await faq.locator("summary").tap();
  assert.match(
    await faq.locator("p").innerText(),
    /쇼핑몰 제작과 홈페이지 내 결제는 지원하지 않아요.*예약 신청/,
  );
  await trigger.scrollIntoViewIfNeeded();
  await trigger.tap();
  await phone.locator('#modu-menu a[href="/examples"]').tap();
  await phone.waitForURL("**/examples");
  await phone.locator(".gx-grid article").first().waitFor();
  assert.equal(await phone.locator(".gx-grid article").count(), catalog.galleryExamples.length);
  await phone.goto("/#examples");
  await phone.waitForLoadState("networkidle");
  await phone.waitForTimeout(600);
  checks.push("320~768px 모바일 메뉴의 터치 영역, 초점, 닫기, 도움말과 템플릿 이동");
  await current(phone).scrollIntoViewIfNeeded();
  const client = await phone.context().newCDPSession(phone);
  const label = await phone.locator(".mp-designs button").nth(5).boundingBox();
  const scroll = await phone.evaluate(() => window.scrollY);
  const slide = (type, dy) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd" ? [] : [{ x: label.x + label.width / 2, y: label.y + label.height / 2 - dy }],
    });
  await slide("touchStart", 0);
  for (const dy of [8, 20, 45, 68]) await slide("touchMove", dy);
  await phone.waitForTimeout(180);
  await slide("touchEnd", 68);
  await phone.waitForFunction((start) => window.scrollY > start + 8, scroll);
  assert.equal(await selected(phone).textContent(), names[0]);
  await phone.evaluate((start) => window.scrollTo({ top: start, behavior: "instant" }), scroll);
  checks.push("디자인 이름 위에서 세로 스크롤해도 선택은 유지");
  const box = await current(phone).boundingBox();
  const y = Math.round(box.y + box.height / 2);
  const touch = (type, x) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", 260);
  for (const x of [242, 218, 195, 172, 149, 125]) await touch("touchMove", x);
  await touch("touchEnd", 125);
  await phone.locator(".mp-designs button").nth(1).and(selected(phone)).waitFor();
  assert.equal(await phone.locator(".site-example-dialog").count(), 0);
  await phone.locator(".mp-designs button").nth(6).tap();
  await phone.locator(".mp-designs button").nth(6).and(selected(phone)).waitFor();
  assert.equal(await phone.locator('.mx[data-site="photographer"]:visible').count(), 1);
  assert.equal(await current(phone).locator("strong").textContent(), "온유 사진");
  await current(phone).tap();
  await pageReady(phone);
  const title = await phone.locator(".site-example-dialog .pc-name").textContent();
  await capture(phone, "after-home-dialog");
  await phone.locator('.site-example-dialog-footer [data-guide="example"]').tap();
  await phone.waitForURL((url) => url.pathname === "/login");
  assert.equal(await phone.locator(".creation-guide").count(), 0);
  if (!process.argv.includes("--preview")) {
    await authenticate(phone, user);
    await phone.locator('.studio[data-slide="hero"]').waitFor({ timeout: 80000 });
    await step(phone, "hero");
    const { uid } = await auth.getUserByEmail(user.email);
    await compareSource(await saved(phone, uid, "hero"), { kind: "example", slug: "photographer" });
    const heading = phone.locator('.work-canvas [data-path="heroTitle"]').first();
    assert.equal(await heading.textContent(), title);
    await heading.tap();
    const field = phone.locator(".canvas-writing textarea"),
      name = "오후의 사진관";
    await field.fill(name);
    await phone.locator(".write-done").tap();
    assert.equal((await saved(phone, uid, "hero")).draft.heroTitle, name);
    await phone.reload();
    await step(phone, "hero");
    assert.equal(await heading.textContent(), name);
    checks.push("390px 스와이프와 전체 보기, 모의 Google 로그인 후 사진가 예시 표지 수정과 복원");
  }
  await record("landing", { names, checks });
} finally {
  await desktop.close();
  await mobile.close();
  await cleanup(user);
  await closeQA();
}
