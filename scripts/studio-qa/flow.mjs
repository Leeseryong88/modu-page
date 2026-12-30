import { browser, pageFor, screen } from "./session.mjs";
import assert from "node:assert/strict";
import {
  action,
  button,
  order,
  start,
  publish,
  pageReady,
  overlook,
  record,
  stored,
  field,
  waitVisiblePhotos,
  checkNav,
} from "./actions.mjs";
const mobile = process.argv.includes("mobile");
const id = "studio-" + (mobile ? "phone" : "desk") + "-" + Date.now().toString(36);
const narrow = mobile && process.argv.includes("narrow");
const prefix = narrow ? "after-narrow-" : mobile ? "after-mobile-" : "after-";
const w = narrow ? 320 : mobile ? 390 : 1440,
  h = narrow ? 640 : mobile ? 844 : 900;
const p = await pageFor(w, h),
  checks = [],
  dimensions = [];
const snap = async (key) => {
  await waitVisiblePhotos(p);
  dimensions.push({ key, ...(await overlook(p)) });
  await screen(p, prefix + key);
};
let stage = "시작";
try {
  await start(p, id, mobile ? 5 : 4, prefix + "start");
  if (!mobile) await p.mouse.move(12, 12);
  await snap("editor");
  assert.equal(await p.locator(".sidebar-body").count(), 0);
  checks.push("예시 선택 후 오직 스크롤 방식");
  await p.locator("a[href$='-services']").first().waitFor({ state: "attached" });
  assert.equal(
    await p.locator(".fo-header nav a[href$='-services']").first().textContent(),
    mobile ? "주문 안내" : "메뉴",
  );
  stage = "사진 교체";
  const hero = p.locator(".work-canvas .pc-visual");
  const oldPhoto = await hero.locator("img").getAttribute("src");
  if (mobile) await hero.tap();
  else await hero.click({ position: { x: 26, y: 32 } });
  await snap("photo-tools");
  await p
    .locator(".photo-tools input")
    .setInputFiles(
      mobile
        ? "public/images/examples-expanded/florist-installation.webp"
        : "public/images/examples-expanded/cafe-bar.webp",
    );
  await p.waitForFunction((previous) => document.querySelector(".work-canvas .pc-image")?.getAttribute("src") !== previous, oldPhoto);
  await pageReady(p);
  await button(p, "구도 조절").click();
  const slider = p.getByLabel("사진 확대 비율");
  await slider.fill("1.17");
  await p.getByLabel("사진 좌우 위치").fill("68");
  await button(p, "적용하기").click();
  await button(p.locator(".photo-tools"), "완료").click();
  assert.match(await p.locator(".work-canvas .pc-image").getAttribute("style"), /1.17/);
  checks.push("사진 교체와 초점·확대");
  stage = "제목과 소개";
  await p.locator(".work-canvas .pc-name").click();
  await p.waitForFunction(() => document.activeElement?.dataset?.field === "name");
  const name = mobile ? "오후의 숲" : "온유 커피";
  const tagline = mobile ? "계절의 꽃을 모아 당신의 마음을 전해요" : "매일 아침 볶은 원두와 계절을 담은 디저트";
  await field(p, "name").fill(name);
  assert.equal(await p.locator(".pc-name textarea").inputValue(), name);
  assert.equal(await p.locator(".sidebar-body").count(), 0);
  if(mobile) await button(p,"다음 문구").tap();
  else await p.keyboard.press("Tab");
  await p.waitForFunction(()=>document.activeElement?.dataset.field==="tagline");
  await field(p, "tagline").fill(tagline);
  assert.equal(await p.locator(".pc-live .pc-name").textContent(), name);
  assert.equal(await p.locator(".pc-tagline textarea").inputValue(), tagline);
  await snap("typing");
  await button(p,"완료").click();
  assert.equal(await p.locator(".pc-live .pc-tagline").textContent(), tagline);
  stage = "버튼";
  await p.locator(".work-canvas .pc-more button").first().click();
  await field(p, "actions.0.label").fill("예약하기");
  await field(p, "actions.0.target").selectOption("external");
  await field(p, "actions.0.url").fill("https://example.test/reserve");
  await p.locator(".sidebar-close").click();
  await p.locator(".work-canvas .fo-bio").click();
  const intro = mobile
    ? "골목 끝 작은 꽃집, 오후의 숲입니다. 선물하는 분의 이야기를 듣고 계절에 어울리는 꽃을 고릅니다."
    : "좋은 커피와 달콤한 빵, 이웃의 하루를 만나는 곳입니다.";
  await field(p, "about").fill(intro);
  await button(p, "완료").click();
  assert.equal(await p.locator(".work-canvas .fo-bio").textContent(), intro);
  checks.push("결과를 눌러 제목·문구·버튼 편집, 소개 즉시 반영");
  stage = "구성";
  await action(p, "페이지 구성");
  const before = await order(p);
  console.log("order", before);
  const key = before.find((x) => !["hero", "contact", "about", "projects"].includes(x));
  assert(key);
  await p
    .locator("#arrange-" + key + " input")
    .first()
    .uncheck();
  assert(!(await order(p)).includes(key));
  const about = p.locator("#arrange-about");
  await about.locator("[aria-expanded]").click();
  await about.locator(".struct-settings input[type=text],.struct-settings input:not([type])").fill("우리 이야기");
  await about.locator(".struct-settings input[type=checkbox]").uncheck();
  assert.equal(await p.locator('.fo-header a[href$="-about"]').count(), 0);
  assert((await order(p)).includes("about"));
  await about.locator(".struct-settings input[type=checkbox]").check();
  const beforeMove = await order(p);
  const index = beforeMove.indexOf("projects");
  const project = p.locator("#arrange-projects");
  for (let i = 0; i < 8 && (await order(p)).indexOf("projects") === index; i++) {
    await project
      .locator(".struct-line>button")
      .nth(index === 1 ? 2 : 1)
      .click();
  }
  assert.notDeepEqual(await order(p), beforeMove);
  await stored(p);
  await snap("menu");
  checks.push("독립 표시, 숨김·메뉴 이름·위아래 이동·자동 저장");
  if (mobile) await p.locator(".sidebar-close").click();
  stage = "미리보기";
  await button(p, "미리보기").click();
  await p.locator(".workspace-preview").waitFor();
  await snap("preview");
  const preview = await order(p);
  await p.locator(".pc-more button").first().click();
  const previewHref = await p.locator(".destination-url").textContent();
  assert.equal(previewHref, "https://example.test/reserve");
  await p.keyboard.press("Escape");
  await p.locator(".destination-url").waitFor({ state: "detached" });
  stage = "공개";
  const site = await publish(p, id, prefix + "publish");
  checks.push("최종 확인, 예시 체크, 주소·QR 코드 저장, 주소 복사");
  await p.locator(".studio-publish").click();
  const update = p.locator(".publish-dialog");
  await update.waitFor();
  assert.doesNotMatch(await update.textContent(), /한 번 더 다듬기|방문자 화면 전체 확인/);
  await button(update, "현재 공개본과 비교").click();
  await button(p.locator(".studio-review"), "공개 설정으로 돌아가기").click();
  await update.locator(".dialog-close").click();
  await update.waitFor({ state: "detached" });
  checks.push("간소화된 업데이트 창에서 공개본 비교 후 돌아오기");
  assert(!site.sample);
  assert.equal(site.draft.name, name);
  assert.equal(site.published.actions[0].url, previewHref);
  assert(site.published.navigation.hidden.includes(key));
  assert.equal(site.published[key]?.length, 0);
  assert(site.draft[key].length > 0);
  assert.equal(site.published.phone, "");
  assert.equal(site.published.address, "");
  assert.equal(site.published.hero.crop.x, 68);
  const v = await pageFor(w, h);
  await v.goto("/" + id);
  await pageReady(v);
  await screen(v, prefix + "visitor");
  assert.deepEqual(await v.locator("[data-part]").evaluateAll((xs) => xs.map((x) => x.dataset.part)), preview);
  assert.equal(await v.locator(".fo-bio").textContent(), intro);
  assert.equal(await v.locator(".pc-more a").first().getAttribute("href"), previewHref);
  const nav = await checkNav(v);
  checks.push("독립 방문자 화면 순서·표지 링크·소개 확인, 메뉴 스크롤과 초점 이동");
  const fillInquiry = async (form) => {
    await form.locator('input[id$="-name"]').fill("모두 연습");
    await form.locator('input[id$="-phone"]').fill("010-0000-0000");
    await form.locator("textarea").fill("방문 예약을 하고 싶어요.");
    await form.locator("input[type=checkbox]").check();
    await form.locator(".inquiry-submit").click();
  };
  assert.equal(await p.locator(".work-canvas form.inquiry-form, .work-canvas .inquiry-submit:enabled").count(), 0);
  const sent = v.waitForResponse((r) => r.url().endsWith("/api/public/inquiries/" + id));
  await fillInquiry(v.locator(".inquiry-form"));
  assert((await sent).ok());
  await v.locator(".inquiry-received").waitFor();
  await p.goto("/dashboard/inquiries");
  const item = p.locator(".inbox-list-item");
  await item.first().waitFor();
  assert.equal(await item.count(), 1);
  assert((await item.innerText()).includes("모두 연습"));
  await item.click();
  assert.equal(await p.locator(".inbox-message p").textContent(), "방문 예약을 하고 싶어요.");
  checks.push("미리보기의 문의 제출 차단과 공개 화면의 문의 제출, 소유자 문의함에 실제 접수 1건");
  await record(narrow ? "scenario-c-narrow" : mobile ? "scenario-c" : "scenario-a", { id, w, h, checks, dimensions, nav });
} catch (e) {
  console.error("Fail", stage, p.url(), (await p.locator("body").innerText()).slice(0, 600));
  await screen(p, "_flow-" + (mobile ? "mobile" : "desktop"));
  throw e;
} finally {
  await browser.close();
}
