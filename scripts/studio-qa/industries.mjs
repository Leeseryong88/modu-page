import assert from "node:assert/strict";
import { browser, pageFor, screen } from "./session.mjs";
import { button, pageReady, record } from "./actions.mjs";
import { readFile } from "node:fs/promises";

const rows = [
  ["우리 동네 카페", "press"],
  ["한식당", "press"],
  ["꽃집", "bloom"],
  ["네일숍", "bloom"],
  ["바닷가 펜션", "cinema"],
  ["요가 강사", "motion"],
  ["웨딩 사진작가", "archive", "작가 소개", "촬영 문의"],
  ["인테리어", "noir"],
  ["제조 기업", "archive"],
  ["작은 도자기 공방", "studio", "공방 소개", "공방에 문의하기"],
  ["프리다이빙 강사", "ocean"],
];
const p = await pageFor();
try {
  const upload = [];
  p.on("request", (r) => {
    if (r.url().endsWith("/api/media/upload")) upload.push(r.method());
  });
  await p.goto("/");
  await p.locator(".mp-intro .mp-cta").click();
  const quick = p.locator(".quick-dialog");
  const text = quick.locator("label input");
  await text.first().fill("계절의 기록");
  await text.nth(2).fill("소중한 순간을 함께합니다");
  const file = await readFile("public/images/examples/florist.webp");
  const picker = quick.locator("input[type=file]");
  await picker.setInputFiles(
    Array.from({ length: 13 }, (_, i) => ({
      name: "preview-" + i + ".webp",
      mimeType: "image/webp",
      buffer: file,
    })),
  );
  await quick.locator(".start-thumbs>div").nth(11).waitFor();
  await quick.locator('[role="alert"]').filter({ hasText: /12장/ }).waitFor();
  assert.equal(await quick.locator(".start-thumbs>div").count(), 12);
  assert(await quick.locator(".start-add-photo").isDisabled());
  await button(p, "12번째 사진 빼기").click();
  assert(await quick.locator(".start-add-photo").isEnabled());
  assert.equal(await quick.locator(".start-thumbs>div").count(), 11);
  for (const [keyword, design, about, contact] of rows) {
    await text.nth(1).fill(keyword);
    await quick.locator(".start-recipe button").click();
    await quick.locator(".start-live .pc-" + design).waitFor();
    assert.equal(await quick.locator(".start-live .pc-name").textContent(), "계절의 기록");
    await quick.locator(".start-title button").click();
    const full = p.locator(".site-example-dialog");
    await pageReady(p);
    assert((await full.locator(".pc-image").first().getAttribute("src")).startsWith("blob:"));
    assert.equal(await full.locator(".fo-page").getAttribute("data-tabs"), "false");
    assert.equal(await full.locator('a[href^="tel:"]').count(), 0);
    assert.equal(await full.locator(".fo-frame").count(), 9);
    if (about) assert((await full.locator('[data-part="about"]').innerText()).includes(about));
    if (contact) assert((await full.locator('[data-part="contact"]').innerText()).includes(contact));
    await button(p, "표지 비교로 돌아가기").click();
    await full.waitFor({ state: "detached" });
  }
  await text.nth(1).fill("도예가");
  await quick.locator(".start-recipe button").waitFor({ state: "detached" });
  await quick.locator(".start-title button").click();
  const artist = p.locator(".site-example-dialog");
  await pageReady(p);
  assert((await artist.locator('[data-part="about"]').innerText()).includes("도예가"));
  assert(!(await artist.locator('[data-part="contact"]').innerText()).includes("공방에 문의하기"));
  assert.deepEqual(upload, []);
  await record("guided-industries", {
    checks: [
      "개인 도예가는 공방의 주문·수업 안내 대신 입력한 직업으로 표시",
      "13장 선택 시 12장만 준비하도록 안내, 한 장 빼고 다시 추가 가능",
      "11개 업종에서 추천 디자인과 실제 전체 화면 확인, 나만의 글·표지·갤러리 9개 유지, 임의 전화 링크와 업로드 없음",
    ],
    rows,
  });
} catch (error) {
  await screen(p, "_industry-fail");
  throw error;
} finally {
  await browser.close();
}
