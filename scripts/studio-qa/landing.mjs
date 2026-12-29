import assert from "node:assert/strict";
import { browser, pageFor, screen, login } from "./session.mjs";
import { record, pageReady, waitVisiblePhotos } from "./actions.mjs";

const p = await pageFor();
const id = "entry-" + Date.now().toString(36);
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
    const footer=modal.locator(".site-example-dialog-footer");
    assert.equal(await footer.locator("[data-guide]").count(),2);
    await footer.locator('[data-guide="example"]').click();
    await p.waitForURL(url => url.pathname === "/login");
    assert.equal(new URL(p.url()).searchParams.get("next"),
      "/dashboard/editor?example=" + examples[i] + "&guided=1&start=example");
    assert.equal(await p.locator(".creation-guide,.quick-dialog").count(), 0);
    await p.goBack();
    await choices.first().waitFor();
  }
  checks.push("예시 8개를 볼 수 있고 작성 시 로그인부터 요청하며 선택한 예시를 유지");
  const phone = await pageFor(390, 844);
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
  const faq = phone.locator("#faq details").filter({ hasText: "바로 예약하거나" });
  await faq.locator("summary").tap();
  assert.match(await faq.locator("p").innerText(), /글과 사진.*표지 버튼/);
  await trigger.scrollIntoViewIfNeeded();
  await trigger.tap();
  await phone.locator('#modu-menu a[href="/examples"]').tap();
  await phone.waitForURL("**/examples");
  await phone.locator(".gx-grid article").first().waitFor();
  assert.equal(await phone.locator(".gx-grid article").count(),8);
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
  assert.equal(await phone.locator('.mx[data-site="photographer"]:visible').count(),1);
  assert.equal(await current(phone).locator("strong").textContent(),"온유 사진");
  await current(phone).tap();
  await pageReady(phone);
  const title = await phone.locator(".site-example-dialog .pc-name").textContent();
  await screen(phone, "after-home-dialog");
  await phone.locator('.site-example-dialog-footer [data-guide="example"]').tap();
  await phone.waitForURL(url => url.pathname === "/login");
  assert.equal(await phone.locator(".creation-guide").count(), 0);
  await login(phone, null, id);
  const guide=phone.locator(".creation-guide"), ownerName="오후의 사진관";
  await guide.locator('[name="name"]').waitFor();
  assert.equal(await guide.locator(".cg-stage .pc-name").textContent(),title);
  await guide.locator('[name="name"]').fill(ownerName);
  await guide.locator(".cg-shortcuts button").click();
  await phone.locator('.creation-guide[data-step="review"]').waitFor();
  assert.equal(await guide.locator(".cg-stage .pc-name").textContent(), ownerName);
  assert.equal(await guide.locator(".cg-stage .pc-archive").count(), 1);
  checks.push("390px 스와이프와 전체 보기, 모의 Google 로그인 후 선택한 예시에 이름 적용");
  if (!process.argv.includes("--preview")) {
    await guide.locator(".cg-continue").click();
    await phone.locator(".work-canvas").waitFor();
    await pageReady(phone);
    assert.equal(await phone.locator(".work-canvas .pc-name").textContent(), ownerName);
    assert.equal(await phone.locator(".work-canvas .pc-archive").count(), 1);
    assert.equal(await phone.locator(".work-canvas .fo-page").getAttribute("data-tabs"), "false");
    checks.push("입력한 제목과 고른 디자인으로 원페이지 초안 생성");
  }
  await record("landing", { names, checks });
} finally {
  await browser.close();
}
