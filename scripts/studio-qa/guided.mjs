import assert from "node:assert/strict";
import { browser, pageFor, login, screen, errors, base, engine } from "./session.mjs";
import { action, button, field, order, stored, pageReady, publish, record, overlook } from "./actions.mjs";

const mobile = process.argv.includes("mobile");
const size = mobile ? 390 : 1440;
const capture = "guided-" + size + (engine === "msedge" ? "" : "-" + engine);
const p = await pageFor(size, mobile ? 844 : 900);
const id = "guided-" + Date.now().toString(36);
const who = "새봄 플라워";
const folder = "public/images/examples-expanded/";
const selected = ["florist-installation.webp", "florist-basket.webp", "../examples/florist.webp"].map(
  (name) => folder + name,
);
const proof = [],
  checks = [];
const shot = async (key) => {
  const m = await overlook(p);
  proof.push({ key, ...m });
  assert.equal(m.extra, 0, key);
  await screen(p, capture + "-" + key);
};
async function dismiss() {
  if (await p.locator(".writing-tools").isVisible()) await button(p, "완료").click();
  if (await p.locator(".sidebar-close").isVisible()) await p.locator(".sidebar-close").click();
}
let stages = 0;
let retry = false;
let stage = "시작하기";
try {
  await p.route("**/api/media/upload", (route) => {
    stages++;
    if (stages === 2 && !mobile && !retry) {
      retry = true;
      return route.fulfill({ status: 503, json: { error: "다시 올려주세요." } });
    }
    return route.continue();
  });
  await p.goto("/");
  await p.locator(".mp-intro .mp-cta").click();
  const form = p.locator(".quick-dialog form");
  await form.locator("input").nth(0).fill(who);
  await form.locator("input").nth(1).fill("동네 꽃집");
  await form.locator("input").nth(2).fill("한 송이씩 골라 선물하는 계절의 꽃");
  await p.locator(".quick-dialog [type=file]").setInputFiles(selected);
  await p.locator(".start-thumbs>div").nth(2).waitFor();
  await p.locator(".start-thumbs>div").nth(1).locator("button").first().click();
  assert.equal(await p.locator(".quick-choices button").count(), 8);
  for (let i = 0; i < 8; i++) {
    const pick = p.locator(".quick-choices button").nth(i);
    await pick.click();
    assert.equal(await p.locator(".start-live .pc-name").textContent(), who);
    const src = await p.locator(".start-live .pc-image").getAttribute("src");
    assert(src.startsWith("blob:"));
    assert.equal(await pick.locator(".pc-image").getAttribute("src"), src);
  }
  await p.locator(".start-recipe button").click();
  assert(await p.locator(".start-live .pc-bloom").count());
  await p.locator(".start-title button").click();
  await pageReady(p);
  assert.equal(await p.locator(".site-example-dialog .pc-live .pc-name").textContent(), who);
  assert.equal(await p.locator(".site-example-dialog [data-part]").count(), 4);
  assert.equal(stages, 0);
  await button(p, "표지 비교로 돌아가기").click();
  await p.locator(".site-example-dialog").waitFor({ state: "detached" });
  await p.locator(".quick-flow").evaluate((e) => (e.scrollTop = 0));
  const bounds = await form.locator("[type=submit]").boundingBox();
  assert(bounds.y >= 0 && bounds.y + bounds.height <= p.viewportSize().height);
  await shot("quick");
  assert.equal(stages, 0);
  await form.locator("button[type=submit]").click();
  await p.locator(".google-auth-button").waitFor();
  assert(!decodeURIComponent(p.url()).includes(who));
  await login(p, null, id);
  stage = "로그인 복원";
  await pageReady(p);
  assert.equal(await p.locator(".pc-live .pc-name").innerText(), who);
  assert((await p.locator(".pc-live .pc-image").getAttribute("src")).startsWith("blob:"));
  assert.equal(stages, 0);
  await shot("restored");
  const start = p.waitForResponse((r) => r.url().endsWith("/api/site/start"));
  await p.locator(".starter-preview-action button").click();
  if (!mobile) {
    await p.locator(".starter-preview-action .field-error").waitFor();
    assert.equal(stages, 2);
    await p.locator(".starter-preview-action button").click();
  }
  const started = await (await start).json();
  assert.equal(stages, mobile ? 3 : 4);
  assert.equal(started.sample, undefined);
  assert.equal(started.exampleOrigin, undefined);
  assert.equal(started.draft.name, who);
  assert.equal(started.draft.layout.top, "bloom");
  assert.equal(started.draft.industry, "꽃집");
  assert.equal(started.draft.navigation.order[0], "projects");
  assert.equal(started.draft.projects.length, 1);
  assert.equal(started.draft.navigation.mode, "scroll");
  await p.locator(".work-canvas").waitFor();
  await pageReady(p);
  assert(!(await p.evaluate(() => sessionStorage.getItem("modu-starting"))));
  checks.push(
    "표지 8종 내 사진 비교, 사진 선택·업종 추천, 로그인 전과 초안 확인 전 전송 0건, 비공개 초안 복원",
  );
  if (!mobile) checks.push("두 번째 사진 전송 실패 후 이미 등록한 첫 번째 사진을 재전송하지 않고 복구");
  await shot("editor");
  stage = "제작 안내";
  await p.locator(".guide-trigger").click();
  await p.locator(".studio-guide").waitFor();
  assert.equal(await p.locator(".studio-guide progress").getAttribute("value"), "4");
  await shot("guide");
  await p.locator(".studio-guide li button").first().click();
  await p.waitForFunction(() => document.activeElement?.dataset.field === "tagline");
  if (mobile) {
    assert.equal(await field(p, "name").isVisible(), false);
    assert.equal(await p.locator(".cp-field:visible").count(), 1);
    await field(p, "tagline").fill("오늘 당신이 고른 꽃 한 다발");
    await shot("single");
    await dismiss();
  }
  checks.push("제작 안내에서 문구 위치로 직접 이동");
  stage = "전체 구성";
  await action(p, "페이지 구성");
  await button(p, "전체 구성 보기").click();
  await p.locator(".map-region").first().waitFor();
  const before = await order(p);
  const regions = await p.locator(".map-region").count();
  assert.equal(regions, before.length);
  const map = p.locator(".map-scroll");
  await p.waitForFunction(() => {
    const e = document.querySelector(".map-scroll");
    return e?.clientHeight >= e?.scrollHeight - 1;
  });
  await shot("map");
  await button(p, "크게 보기").click();
  assert(await map.evaluate((el) => el.scrollHeight >= el.clientHeight));
  await button(p, "한눈에 보기").click();
  if (!mobile) {
    await p.locator(".map-region").nth(1).dragTo(p.locator(".map-region").nth(2));
  } else {
    await p.locator(".map-list li").nth(1).locator("button").last().click();
  }
  await p.waitForFunction(
    (part) => document.querySelectorAll(".work-canvas [data-part]")[2]?.dataset.part === part,
    before[1],
  );
  assert.notDeepEqual(await order(p), before);
  await p.locator(".map-region").nth(1).click();
  await p.locator(".map-dialog").waitFor({ state: "detached" });
  await p.locator(".cp-select select").waitFor();
  assert.equal(await p.locator(".cp-select select").inputValue(), before[2]);
  await dismiss();
  await button(p, "실행 취소").click();
  assert.deepEqual(await order(p), before);
  checks.push("축소본을 통한 이동·순서 변경과 실행 취소");
  stage = "사진 자동 배치";
  await p.locator(".guide-trigger").click();
  await button(p, "사진 자동 배치").click();
  await p.locator(".library-upload input").setInputFiles([selected[2], selected[1]]);
  const proposed = button(p, "2장 배치 미리보기");
  await proposed.click();
  const dialog = p.locator(".studio-review");
  await dialog.waitFor();
  const old = await p.locator(".work-canvas .pc-image").getAttribute("src");
  assert.equal(await dialog.locator(".review-column .pc-image").last().getAttribute("src"), old);
  await dialog.locator(".arrange-options input").first().check();
  const proposal = await dialog.locator(".review-column .pc-image").last().getAttribute("src");
  assert.notEqual(old, proposal);
  if (!mobile) {
    // A photo can still be zoomed from hovering the editor behind this
    // dialog. Check its clipping boundary and the settled button geometry.
    const frames = await p.locator(".fo-frame").evaluateAll((buttons) =>
      buttons.filter((b) => b.clientWidth && b.scrollWidth > b.clientWidth + 3).map((b) => ({
        extra: b.scrollWidth - b.clientWidth,
        clip: getComputedStyle(b).overflowX,
        hasPhoto: !!b.querySelector("img"),
        text: b.innerText.trim(),
      })),
    );
    for (const frame of frames) {
      assert(["hidden", "clip"].includes(frame.clip));
      assert(frame.hasPhoto && !frame.text);
    }
    assert.equal((await overlook(p)).extra, 0);
    await dialog.locator(".review-title").hover();
    await p.waitForFunction(() => [...document.querySelectorAll(".fo-frame")].every(
      (b) => !b.clientWidth || b.scrollWidth <= b.clientWidth + 3,
    ));
    proof.push({ key: "arrange-photo-motion", frames });
  }
  await shot("arrange");
  if (mobile) {
    await button(dialog, "지금 초안").click();
    await button(dialog, "적용 후").click();
  }
  await button(dialog, "취소").click();
  assert.equal(await p.locator(".work-canvas .pc-image").getAttribute("src"), old);
  await proposed.click();
  await dialog.locator(".arrange-options input").first().check();
  await button(dialog, "초안에 적용").click();
  await pageReady(p);
  assert.equal(await p.locator(".work-canvas .pc-image").getAttribute("src"), proposal);
  await button(p, "실행 취소").click();
  assert.equal(await p.locator(".work-canvas .pc-image").getAttribute("src"), old);
  await button(p, "다시 실행").click();
  assert.equal(await p.locator(".work-canvas .pc-image").getAttribute("src"), proposal);
  checks.push("보관함에서 자동 배치, 원래 사진 보호, 교체 동의, 취소·적용·실행 취소·다시 실행");
  stage = "다듬기";
  await action(p, "디자인");
  await button(p, "디자인 다듬기").click();
  await dialog.locator(".finish-list li").first().waitFor();
  await shot("finish");
  if (!mobile) {
    await button(dialog, "넓게 비교").click();
    assert.equal(await dialog.locator(".review-switch").isVisible(), true);
    await button(dialog, "지금 초안").click();
    await button(dialog, "나란히 보기").click();
    assert.equal(await dialog.locator(".review-switch").isVisible(), false);
  }
  await button(dialog, "초안에 적용").click();
  await p.locator(".work-canvas .folio[data-spacing]").waitFor();
  await button(p, "실행 취소").click();
  assert.equal(await p.locator(".work-canvas .folio[data-spacing]").count(), 0);
  await button(p, "다시 실행").click();
  await stored(p);
  const site = await publish(p, id);
  assert(site.published.finish);
  assert.equal(site.published.name, who);
  const visitor = await pageFor(size, mobile ? 844 : 900);
  const live = await visitor.goto("/" + id);
  assert.equal(live.status(), 200);
  await pageReady(visitor);
  assert.equal(await visitor.locator(".folio").getAttribute("data-spacing"), site.published.finish.spacing);
  assert.equal(await visitor.locator(".pc-live .pc-name").textContent(), who);
  assert.equal(await visitor.locator("#modu-visitor").getAttribute("data-visits"), null);
  assert.equal(await visitor.locator(".editor-sidebar,.studio-guide,.studio-review").count(), 0);
  await screen(visitor, capture + "-public");
  checks.push("다듬기 비교, 한 번에 취소·다시 실행, 발행, 방문자 렌더링과 편집기 일치");
  stage = "공개본 비교";
  await p.locator(".work-canvas .pc-name").click();
  await field(p, "name").fill("외부 미공개 초안");
  await dismiss();
  await stored(p);
  await p.locator(".studio-publish").click();
  await button(p, "현재 공개본과 비교").click();
  await dialog.waitFor();
  assert.deepEqual(await dialog.locator(".pc-live .pc-name").allTextContents(), [who, "외부 미공개 초안"]);
  await shot("compare");
  await button(p, "공개 설정으로 돌아가기").click();
  await p.locator(".publish-dialog").waitFor();
  await visitor.reload();
  assert.equal(await visitor.locator(".pc-live .pc-name").textContent(), who);
  checks.push("다른 방문자에게 공개본만 제공하고 수정본·공개본을 비교해 발행 창으로 돌아가기");
  await record(capture, { engine, checks, proof, errors });
  console.log(base + "/" + id);
} catch (e) {
  console.log(stage, (await p.locator("body").innerText()).slice(0, 300));
  await screen(p, "_guided-fail-" + size + "-" + engine);
  throw e;
} finally {
  await browser.close();
}
