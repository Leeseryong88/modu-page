import assert from "node:assert/strict";
import { browser, pageFor, screen } from "./session.mjs";
import { start, field, stored, publish, pageReady, record, button, overlook } from "./actions.mjs";

const id = "visit-" + Date.now().toString(36);
const p = await pageFor(1440, 900);
const v = await pageFor(375, 812);
const visit = async () => {
  await v.goto("/" + id);
  await pageReady(v);
};
const checks = [];
try {
  await start(p, id, 4);
  await button(p.locator(".sidebar-tabs"), "글과 사진").click();
  await p.locator(".cp-select select").selectOption("contact");
  assert.equal(await p.locator(".fo-details").count(), 0);
  assert.equal(await p.locator(".fo-services img").count(), 0);
  assert(!(await p.locator(".fo-reach").innerText()).includes("전화"));
  await field(p, "inquiryEnabled").uncheck();
  await stored(p);
  await publish(p, id);
  await visit();
  assert.equal(
    await v
      .locator(
        '[data-part=contact],.inquiry-section,.public-mobile-contact,.fo-header a[href="#contact"],.pc-more a[href="#contact"]',
      )
      .count(),
    0,
  );
  checks.push("연락 수단이 없으면 문의 양식·상단 메뉴·표지 문의 버튼을 생략");
  await field(p, "phone").fill("010-0000-0000");
  await field(p, "kakao").fill("https://pf.kakao.com/example");
  await field(p, "hours").fill("수요일부터 일요일, 오전 9시부터 오후 6시까지");
  await field(p, "address").fill("방문 전 먼저 연락해 주세요");
  await stored(p);
  await publish(p, id);
  await visit();
  const quick = v.locator(".public-mobile-contact");
  const bar = await quick.boundingBox();
  assert(bar && Math.abs(bar.y + bar.height - 812) <= 1);
  assert.equal(await v.locator(".inquiry-section").count(), 0);
  assert.equal(await v.locator(".fo-details [data-path=address],.fo-details p").count(), 2);
  assert.equal(await quick.locator("a").first().getAttribute("href"), "tel:01000000000");
  assert.equal(await quick.locator("a").last().getAttribute("href"), "https://pf.kakao.com/example");
  await v.locator(".pc-more a[href='#contact']").click();
  await v.waitForTimeout(1300);
  const layouts = [];
  for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await v.setViewportSize({ width, height: width < 600 ? 770 : 900 });
    await v.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    // The gallery image scales inside a clipped frame on hover. Reflow can
    // put the pointer on that image. Check clipping, then measure at rest.
    const hovered = v.locator(".fo-frame:hover");
    if (await hovered.count()) {
      assert(["hidden", "clip"].includes(await hovered.first().evaluate((el) => getComputedStyle(el).overflowX)));
    }
    await v.mouse.move(1, 1);
    await v.waitForTimeout(520);
    const layout = await overlook(v);
    const bottom = await v.locator(".fo-footer a").evaluateAll((links) =>
      Math.max(...links.map((el) => el.getBoundingClientRect().bottom)),
    );
    const top = await quick.evaluate((el) => (el.offsetHeight ? el.getBoundingClientRect().top : innerHeight));
    if (width === 375 || width === 1440) await screen(v, "contact-" + width);
    assert.equal(await quick.isVisible(), width < 700);
    layouts.push({ ...layout, footerCovered: Math.max(0, Math.ceil(bottom - top)) });
  }
  console.log("footer", JSON.stringify(layouts.map((l) => [l.width, l.footerCovered, l.extra, l.overflow])));
  assert(layouts.every((l) => !l.extra && !l.footerCovered && !l.overflow.length));
  await v.setViewportSize({ width: 375, height: 770 });
  await v.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await v.getByRole("link", { name: "맨 위로", exact: true }).click();
  await v.waitForFunction(() => document.activeElement?.id === "business-top");
  await v.waitForFunction(() => window.scrollY < 80);
  await button(p, "미리보기").click();
  await p.locator(".fo-contact-buttons button").first().click();
  assert.equal(await p.locator(".destination-url").textContent(), "tel:01000000000");
  checks.push(
    "연락처를 등록하면 전화·카카오톡 연결과 영업시간·주소, 모바일 고정 버튼 및 푸터 표시, 미리보기 대체 안내",
  );
  await p.keyboard.press("Escape");
  await button(p, "편집으로 돌아가기").click();
  if (!(await p.locator(".cp-select select").isVisible())) await button(p.locator(".sidebar-tabs"), "글과 사진").click();
  await p.locator(".cp-select select").selectOption("hero");
  await field(p, "region").fill("연남동");
  for (const [part, path] of [
    ["about", "region"],
    ["contact", "region"],
    ["contact", "name"],
    ["about", "name"],
  ]) {
    const copy = p.locator('[data-part="' + part + '"] [data-path="' + path + '"]').first();
    await copy.click();
    assert(await copy.locator(".canvas-writing textarea").evaluate((el) => el === document.activeElement));
    assert.equal(await p.locator(".sidebar-body").count(), 0);
    const remains = await copy.evaluate((el) => {
      const view = el.closest(".work-canvas").getBoundingClientRect(),
        r = el.getBoundingClientRect();
      return r.bottom > view.top + 60 && r.top < view.bottom;
    });
    assert(remains, part + " " + path);
  }
  await field(p, "name").fill("연남 작업실");
  await button(p.locator(".writing-tools"), "완료").click();
  assert.equal(await p.locator(".fo-details strong").textContent(), "연남 작업실");
  assert.equal(await p.locator(".fo-location [data-path=name]").textContent(), "연남 작업실");
  await stored(p);
  await visit();
  assert.equal(
    await v.locator(".fo-details strong").textContent(),
    (await v.locator(".pc-name").textContent()).trim(),
  );
  assert.notEqual(await v.locator(".fo-details strong").textContent(), "연남 작업실");
  assert.equal(await v.locator(".fo-location").count(), 0);
  checks.push(
    "소개와 문의에서 상호와 지역을 바로 수정하고, 미발행 변경은 방문자에게 노출되지 않음",
  );
  await record("contact", { checks, layouts });
} catch (error) {
  await screen(p, "_contact-error");
  throw error;
} finally {
  await browser.close();
}
