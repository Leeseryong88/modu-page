import { browser, pageFor, screen, errors } from "./session.mjs";
import { button, field, action, order, start, stored, record, chooseDesign, overlook } from "./actions.mjs";
import assert from "node:assert/strict";
const p = await pageFor();
const id = "design-" + Date.now().toString(36);
let last,
  stage = "";
const checks = [];
const info = (c) =>
  Object.fromEntries(
    Object.entries(c).filter(
      ([k]) => !["color", "layout", "gallery", "typography", "aboutLayout", "surfaces"].includes(k),
    ),
  );
async function flush() {
  const save = p.locator(".studio-save");
  if (await save.isEnabled()) await save.click();
  await stored(p);
  return (await last).draft;
}
// Record the most recent response in arrival order, regardless of how long Playwright takes to read its body.
p.on("response", (r) => {
  if (r.ok() && new URL(r.url()).pathname === "/api/site") last = r.json();
});
const keys = () => p.locator(".struct-row").evaluateAll((rows) => rows.map((el) => el.id));
const arrange = (x) => p.locator("#arrange-" + x);
try {
  stage = "새 사진과 문구";
  await start(p, id, 4);
  await action(p, "글과 사진");
  await field(p, "name").fill("홍연 커피");
  await p.locator('[data-placement="hero"]').click();
  await p.locator(".library-upload input").setInputFiles("public/images/examples-expanded/cafe-bakery.webp");
  await p.locator(".content-panel").waitFor();
  await p.locator(".cp-select select").selectOption("contact");
  await field(p, "phone").fill("010-0000-0000");
  await button(p, "외부 링크 추가").click();
  await field(p, "links.0.label").fill("사진첩");
  await field(p, "links.0.url").fill("https://example.test/photos");
  const first = await flush();
  assert.equal(first.name, "홍연 커피");
  stage = "디자인과 레이아웃";
  await action(p, "디자인");
  await p.locator(".look-card").nth(3).click();
  await p.locator(".work-canvas .theme-motion").waitFor();
  assert.equal(await p.locator(".studio-publish").isDisabled(), true);
  await p.locator(".compare-actions button").first().click();
  await p.locator(".work-canvas .theme-press").waitFor();
  await chooseDesign(p, 7);
  await p.locator(".work-canvas .theme-noir").waitFor();
  await action(p, "글과 사진");
  await p.locator(".cp-select select").selectOption("about");
  await p.locator(".section-layout summary").click();
  for (const choice of ["사진 왼쪽", "가운데", "사진 배경", "세로형", "글 중심", "사진 오른쪽"]) {
    await button(p, choice).click();
    if (choice === "사진 배경") await screen(p, "after-layout");
    if (choice === "글 중심") assert.equal(await p.locator(".fo-story .fo-photo").isVisible(), false);
  }
  await button(p, "연한 색").click();
  await p.locator(".cp-select select").selectOption("projects");
  await p.locator(".section-layout summary").click();
  for (const choice of ["대표작 강조", "격자", "큰 사진", "매거진", "원본 비율", "옆으로 넘기기"]) {
    await button(p, choice).click();
    const frames = p.locator(".fo-works .fo-frame");
    assert.equal(await frames.count(), first.projects.length);
  }
  await action(p, "디자인");
  await p.locator(".design-options select").selectOption("sans");
  await button(p, "포레스트 그린").click();
  const updated = await flush();
  assert.deepEqual(info(updated), info(first));
  assert.deepEqual(
    [updated.color, updated.typography, updated.gallery, updated.layout.top, updated.aboutLayout],
    ["green", "sans", "strip", "noir", "right"],
  );
  checks.push(
    "사진·전화·링크·글 입력, 임시 비교 취소, 전체 디자인과 소개 6종·갤러리 6종·색·서체 변경, 데이터 대조",
  );
  stage = "실행 취소";
  for (let i = 0; i < 16; i++) await button(p, "실행 취소").click();
  await p.locator(".work-canvas .theme-press").waitFor();
  assert.deepEqual(await flush(), first);
  await button(p, "다시 실행").click();
  await p.locator(".work-canvas .theme-noir").waitFor();
  await p.keyboard.press("Control+z");
  await p.locator(".work-canvas .theme-press").waitFor();
  checks.push("16단계 실행 취소 후 초안 전체 일치, 다시 실행과 Ctrl+Z");
  stage = "복제와 개별 편집";
  await action(p, "페이지 구성");
  await arrange("about").locator("[aria-expanded]").click();
  await button(arrange("about"), "복제").click();
  const copy = (await order(p)).find((k) => k.startsWith("block-"));
  assert.ok(copy);
  assert.equal(await field(p, "about").inputValue(), first.about);
  await field(p, "about").fill("세상에 하나뿐인 공간");
  const dup = await flush();
  assert.equal(dup.about, first.about);
  assert.equal(dup.blocks[0].data.about, "세상에 하나뿐인 공간");
  assert.equal(await p.locator('[data-part="' + copy + '"] .fo-photo').count(), 1);
  stage = "순서 조작";
  await action(p, "페이지 구성");
  const from = await keys();
  await arrange(copy).locator(".struct-name").press("Alt+ArrowUp");
  assert.equal((await keys()).indexOf("arrange-" + copy), from.indexOf("arrange-" + copy) - 1);
  const beforeDrag=await keys();
  const target=beforeDrag.indexOf("arrange-services");
  const moved=beforeDrag.indexOf("arrange-"+copy);
  assert(target>=0 && moved>=0 && target!==moved);
  const expected=[...beforeDrag];
  expected.splice(target,0,...expected.splice(moved,1));
  await arrange(copy).locator(".grip").dragTo(arrange("services"));
  assert.deepEqual(await keys(),expected);
  await arrange(copy).locator("[aria-expanded]").click();
  p.once("dialog", (d) => d.accept());
  await button(arrange(copy), "삭제").click();
  assert(!(await order(p)).includes(copy));
  await button(p, "실행 취소").click();
  assert((await order(p)).includes(copy));
  await arrange(copy).locator(".struct-line input").uncheck();
  const hidden = await flush();
  assert.equal(hidden.blocks[0].data.about, dup.blocks[0].data.about);
  await p.reload();
  await p.locator(".studio").waitFor();
  assert(!(await order(p)).includes(copy));
  await action(p, "페이지 구성");
  await arrange(copy).locator(".struct-line input").check();
  assert.equal(await p.locator('[data-part="' + copy + '"] .fo-bio').textContent(), dup.blocks[0].data.about);
  checks.push("영역 복제 후 내용과 사진 독립 유지, 키보드·드래그 정렬, 삭제 복원, 저장·새로고침 후 숨김 해제");
  stage = "캔버스 사이 추가";
  await p.locator('[data-part="' + copy + '"] .canvas-insert').click();
  await p.locator(".add-section-dialog button").filter({ hasText: "사진과 글" }).first().click();
  await field(p, "about").fill("추가한 소개");
  const added = await flush();
  assert.equal(added.blocks.length, 2);
  assert.equal(added.blocks[1].data.about, "추가한 소개");
  await p.reload();
  await p.locator(".studio").waitFor();
  assert.deepEqual((await last).draft, added);
  const parts = await order(p);
  assert.equal(parts.indexOf(added.blocks[1].id), parts.indexOf(copy) + 1);
  checks.push("미리보기에서 영역 사이에 새 소개 추가·저장");
  await record("scenario-b", { checks, layout: await overlook(p), errors });
} catch (e) {
  console.log("failed", stage, (await p.locator("body").innerText()).slice(0, 300));
  await screen(p, "_design-failure");
  throw e;
} finally {
  await browser.close();
}
