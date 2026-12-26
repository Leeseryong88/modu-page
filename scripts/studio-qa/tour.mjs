import assert from "node:assert/strict";
import { browser, engine, login, pageFor, screen } from "./session.mjs";
import { action, button, pageReady, record, widths } from "./actions.mjs";

const id = "tour-" + Date.now().toString(36);
const p = await pageFor(390, 844);
const heights = [568, 667, 844, 932, 1024, 768, 900, 1080];
const sizes = widths.map((width, index) => ({ width, height: heights[index] }));
const checks = [];
const dimensions = [];
const title = "우리 동네 꽃과 작업실";
const photos = ["public/images/examples/florist.webp", "public/images/examples/florist-detail.webp"];
const popup = p.locator(".quick-dialog");
const inputs = popup.locator("label input");
const save = popup.locator("button[type=submit]");
const shot = async (key, sizes = p.viewportSize()) => {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(120);
  const box = await p
    .locator('[role="dialog"]:visible')
    .last()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        horizontal: Math.max(
          document.documentElement.scrollWidth - innerWidth,
          el.scrollWidth - el.clientWidth,
        ),
        offScreen: Math.round(Math.max(0, -r.left, r.right - innerWidth, -r.top, r.bottom - innerHeight)),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    });
  const row = { key, ...sizes, dialog: box };
  dimensions.push(row);
  assert(box.horizontal <= 1 && box.offScreen <= 1, JSON.stringify(row));
  if (engine === "msedge") await screen(p, "tour-" + key + "-" + sizes.width);
};
async function clearModal(selector) {
  await p.keyboard.press("Escape");
  await p.locator(selector).waitFor({ state: "detached" });
}
try {
  await login(p, "/dashboard/editor", id);
  await p.locator(".start-custom").click();
  await inputs.first().fill(title);
  await inputs.nth(1).fill("꽃집");
  await inputs.nth(2).fill("시즌별 꽃다발과 작은 정원");
  await popup.locator("input[type=file]").setInputFiles(photos);
  await p.locator(".start-thumbs>div").nth(1).waitFor();
  await popup.locator(".start-recipe button").click();
  await p.locator(".start-live .pc-bloom").waitFor();
  for (const size of sizes) {
    await p.setViewportSize(size);
    await popup.evaluate((e) => {
      e.scrollTop = 0;
      e.querySelector(".quick-flow").scrollTop = 0;
    });
    await shot("start", size);
    const chosen = await popup.locator('.quick-choices [aria-pressed="true"]').boundingBox();
    assert(chosen.x >= 0 && chosen.x + chosen.width <= size.width, "선택한 표지가 화면 밖에 있습니다.");
    if (size.width <= 800) {
      const bounds = await save.boundingBox();
      assert(bounds.y > 0 && bounds.y + bounds.height <= size.height);
      await inputs.last().focus();
      await inputs.last().evaluate((e) => e.scrollIntoView({ block: "nearest" }));
      assert((await inputs.last().boundingBox()).y + 40 <= (await save.boundingBox()).y + 2);
    }
  }
  await p.setViewportSize(sizes[2]);
  await save.click();
  await pageReady(p);
  assert.equal(await p.locator(".pc-live .pc-name").textContent(), title);
  await clearModal(".site-example-dialog");
  await p.locator(".start-custom").click();
  assert.equal(await inputs.first().inputValue(), title);
  assert.equal(await p.locator(".start-thumbs>div").count(), 2);
  assert.equal(await p.locator(".start-live .pc-bloom").count(), 1);
  await button(p, "1번째 사진 빼기").click();
  await button(p, "디자인 목록으로").click();
  await p.locator(".start-custom").click();
  assert.equal(await p.locator(".start-thumbs>div").count(), 2);
  await clearModal(".quick-dialog");
  checks.push("디자인 재선택 시 이전 선택·사진·글 보존, 취소 시 적용 안 함");
  // Expire only the short-lived preview created in this isolated browser.
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const id = sessionStorage.getItem("modu-starting");
        const opening = indexedDB.open("modu-quick-preview", 1);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const db = opening.result;
          const tx = db.transaction("photos", "readwrite");
          const store = tx.objectStore("photos");
          const read = store.get(id);
          read.onsuccess = () => store.put({ ...read.result, expires: Date.now() - 1000 }, id);
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
  );
  await p.reload();
  await p.locator(".starter-intro [role=alert]").waitFor();
  assert(await p.locator(".start-looks button").first().isDisabled());
  await p.locator(".start-custom").click();
  assert.equal(await inputs.first().inputValue(), title);
  assert.equal(await p.locator(".start-thumbs>div").count(), 0);
  await popup.locator("input[type=file]").setInputFiles(photos);
  await p.locator(".start-thumbs>div").nth(1).waitFor();
  await save.click();
  await p.locator(".starter-preview-action button").click();
  await p.locator(".work-canvas").waitFor();
  await pageReady(p);
  assert.equal(await p.locator(".pc-live .pc-name").textContent(), title);
  checks.push("사진 임시 저장 만료 시 이름과 소개 유지, 재선택 후 초안 만들기");
  for (const size of sizes) {
    await p.setViewportSize(size);
    await p.locator(".guide-trigger").click();
    await p.locator(".studio-guide").waitFor();
    await shot("guide", size);
    await button(p, "전체 구성 보기").click();
    await p.locator(".map-region").first().waitFor();
    await p.waitForFunction(() => {
      const e = document.querySelector(".map-scroll");
      return e && e.scrollHeight <= e.clientHeight + 1;
    });
    await shot("map", size);
    await clearModal(".map-dialog");
    await p.locator(".guide-trigger").click();
    await button(p, "디자인 다듬기").click();
    await p.locator(".review-site:visible").first().waitFor();
    await shot("review", size);
    const box = p.locator(".review-site:visible").first();
    const heading = await box.locator(".pc-name").boundingBox();
    const bar = await box.locator(".fo-header").boundingBox();
    const bounds = await box.boundingBox();
    assert(
      heading.y >= bar.y + bar.height - 2 && heading.y + heading.height <= bounds.y + bounds.height + 1,
      "바뀐 제목이 비교창 안에 보여야 합니다. " + JSON.stringify({ size, heading, bounds, bar }),
    );
    await clearModal(".studio-review");
  }
  checks.push("빠른 시작, 제작 안내, 전체 구성, 다듬기 8개 너비의 대화상자 확인");
  await action(p, "페이지 구성");
  await p.locator("#arrange-contact input[type=checkbox]").first().uncheck();
  await p.locator(".guide-trigger").click();
  const progress = p.locator(".studio-guide progress");
  assert.equal(await progress.getAttribute("max"), "4");
  assert.equal(await progress.getAttribute("value"), "3");
  await clearModal(".studio-guide");
  await button(p, "실행 취소").click();
  await p.locator(".guide-trigger").click();
  assert.equal(await progress.getAttribute("max"), "5");
  assert.equal(await progress.getAttribute("value"), "4");
  checks.push("문의 영역을 숨기면 선택 항목이 진행률에서 빠지고 다시 표시하면 복원");
  await record("tour-" + engine, { checks, dimensions });
} catch (error) {
  console.log(dimensions.at(-1), (await p.locator("body").innerText()).slice(0, 200));
  await screen(p, "_tour-error-" + engine);
  throw error;
} finally {
  await browser.close();
}
