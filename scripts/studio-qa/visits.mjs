import assert from "node:assert/strict";
import { browser, pageFor, base, screen } from "./session.mjs";
import { button, field, publish, record, stored, start, pageReady, widths, overlook } from "./actions.mjs";
import sharp from "sharp";
import QRCode from "qrcode";
import { readFile } from "node:fs/promises";
const p = await pageFor();
const slug = "garden-" + Date.now().toString(36);
const checks = [],
  dimensions = [];
// Check the actual text sent to the card canvas and the public URL symbol
// in the downloaded pixels, including the four-module white border.
async function verifyCard(poster, title) {
  const download = p.waitForEvent("download");
  await poster.getByText("이미지 저장").click();
  const file = await download;
  assert.equal(file.suggestedFilename(), slug + "-card.png");
  const png = sharp(await readFile(await file.path()));
  const info = await png.metadata();
  assert.deepEqual([info.width, info.height, info.format], [1080, 1350, "png"]);
  const lines = await p.evaluate(() => window.posterLines);
  assert(lines.includes(title));
  assert(!lines.join("").includes("이 내용은 공개하지 않음"));
  const { modules } = QRCode.create(base + "/" + slug, { errorCorrectionLevel: "M" });
  const pixels = await png.removeAlpha().greyscale().raw().toBuffer();
  assert.equal(pixels.length, info.width * info.height);
  const point = (v) => Math.floor(((v + 4.5) * 202) / (modules.size + 8));
  for (let y = -4; y < modules.size + 4; y++)
    for (let x = -4; x < modules.size + 4; x++) {
      const ink = pixels[(1112 + point(y)) * info.width + 808 + point(x)] < 128;
      const inside = y >= 0 && y < modules.size && x >= 0 && x < modules.size;
      assert.equal(ink, inside && !!modules.get(y, x), "Public URL symbol " + x + ", " + y);
    }
  return { width: info.width, height: info.height, qrModules: modules.size, quietZone: 4, publicTitle: true };
}
let step = "시작";
try {
  await p.addInitScript(() => {
    window.posterLines = [];
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.width === 1080 && this.canvas.height === 1350) window.posterLines.push(args[0]);
      return draw.apply(this, args);
    };
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data) =>
        (window.lastShare = { title: data.title, url: data.url, count: data.files?.length }),
    });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  });
  await start(p, slug, 5);
  step = "예시 점검";
  await p.locator(".studio-publish").click();
  const sample = p.locator(".publish-dialog .sample-review");
  await sample.locator(":scope > summary").click();
  const sampleRows = sample.locator(".sample-scroll button");
  const n = await sampleRows.count();
  assert(n > 4);
  const photos = await sampleRows.locator("img").count();
  assert(photos > 0 && photos < n);
  await button(sample, "사진 " + photos).click();
  assert.equal(await sampleRows.count(), photos);
  assert.equal(await sampleRows.locator("img").count(), photos);
  await button(sample, "글 " + (n - photos)).click();
  assert.equal(await sampleRows.count(), n - photos);
  assert.equal(await sampleRows.locator("img").count(), 0);
  await button(sample, "전체").click();
  const group = sample.locator(".sample-scroll details").nth(1);
  await group.locator("summary").click();
  await group.locator("button").first().waitFor();
  assert.equal(await sampleRows.count(), n);
  checks.push("남은 예시를 영역과 사진·글로 필터링하고 원래 위치로 돌아오기");
  await screen(p, "guided-examples");
  await sample.getByRole("button", { name: /이름 / }).first().click();
  await p.waitForFunction(() => document.activeElement?.dataset?.field === "name");
  const title = "아침의 정원";
  await field(p, "name").fill(title);
  await p.locator(".guide-trigger").click();
  const guide = p.locator(".studio-guide");
  await guide.locator(".sample-review > summary").click();
  assert.equal(await guide.locator(".sample-review .sample-scroll button").count(), n - 1);
  await guide.getByRole("button", { name: /대표 사진.*교체/ }).click();
  await p.locator(".library-upload input").setInputFiles("public/images/examples/florist-detail.webp");
  await p.locator(".content-panel").waitFor();
  await pageReady(p);
  await p.locator(".cp-select select").selectOption("contact");
  await field(p, "phone").fill("010-0000-0000");
  await stored(p);
  const site = await publish(p, slug);
  assert.equal(site.published.name, title);
  assert(!Object.hasOwn(site.published, "exampleOrigin"));
  checks.push("공개 전 예시 위치, 항목별 수정과 사진 선택, 수정 후 목록 감소");
  step = "공개본으로 홍보 이미지 생성";
  await p.locator(".work-canvas .pc-name").click();
  await field(p, "name").fill("이 내용은 공개하지 않음");
  await stored(p);
  await p.goto("/dashboard");
  const stats = p.locator(".visit-stats");
  await stats.waitFor();
  assert.equal(await stats.locator(".visit-enable").getAttribute("aria-pressed"), "false");
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  await button(p, "인스타 프로필 링크 복사").click();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), base + "/" + slug);
  await button(p, "앱으로 공유").click();
  assert.deepEqual(await p.evaluate(() => window.lastShare), {
    title,
    url: base + "/" + slug,
    count: undefined,
  });
  await button(p, "홍보 이미지").click();
  const poster = p.locator(".share-card");
  await poster.locator("img").waitFor();
  assert((await poster.locator("img").getAttribute("alt")).includes(title));
  await screen(p, "guided-poster");
  const withPhoto = await verifyCard(poster, title);
  await button(poster, "앱으로 공유").click();
  assert.equal(await p.evaluate(() => window.lastShare.count), 1);
  await button(poster, "닫기").click();
  checks.push("주소 복사, 공개 제목만 사용한 홍보 PNG 1080×1350 저장, 공유 API 호출 인자 모의 검사");
  step = "대표 사진을 읽지 못한 경우 글 기반 홍보 이미지로 복구";
  await p.evaluate(() => {
    window.posterLines = [];
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (!this.src.includes("/api/media/")) return original.call(this);
      HTMLImageElement.prototype.decode = original;
      return Promise.reject(new Error("Simulated image decode error"));
    };
  });
  await button(p, "홍보 이미지").click();
  await poster.getByRole("alert").filter({ hasText: "공개 사진을 읽지 못했어요" }).waitFor();
  await button(poster, "글로만 만들기").click();
  await poster.locator("img").waitFor();
  const textOnly = await verifyCard(poster, title);
  await button(poster, "닫기").click();
  checks.push(
    "대표 사진 해석 실패 시 글로 복구, 두 PNG의 공개 제목·QR 패턴·흰색 여백과 미공개 초안 제외 확인",
  );
  step = "기본 해제와 접근";
  const visitor = await pageFor(390, 844);
  const hits = [];
  const endpoint = "/api/public/views/" + slug;
  visitor.on("request", (r) => {
    if (r.url().endsWith(endpoint)) hits.push(r.postDataJSON());
  });
  await visitor.goto("/" + slug);
  await pageReady(visitor);
  assert.equal(await visitor.locator(".pc-live .pc-name").textContent(), title);
  assert.equal(await visitor.locator("#modu-visitor").getAttribute("data-visits"), null);
  assert.equal((await visitor.request.get(base + "/api/site/stats")).status(), 401);
  assert.equal(hits.length, 0);
  await button(p, "통계 켜기").click();
  await stats.locator("dl").waitFor();
  assert.deepEqual(await stats.locator("dd").allTextContents(), ["0", "0", "0", "0"]);
  step = "첫 방문";
  const waitHit = () => visitor.waitForResponse((r) => r.url().endsWith(endpoint), { timeout: 13000 });
  const initial = waitHit();
  await visitor.reload();
  assert.equal((await initial).status(), 204);
  assert.equal(hits[0].view, true);
  assert.equal(hits[0].first, true);
  assert(hits[0].parts.includes("hero"));
  assert.deepEqual(Object.keys(hits[0]).sort(), ["first", "parts", "phone", "proof", "view"]);
  step = "전화 클릭과 문의";
  await visitor.evaluate(() =>
    window.addEventListener(
      "click",
      (e) => {
        if (e.target.closest('a[href^="tel:"]')) e.preventDefault();
      },
      true,
    ),
  );
  const phone = waitHit();
  await visitor.locator('a[href^="tel:"]:visible').first().click();
  assert.equal((await phone).status(), 204);
  assert(hits.some((h) => h.phone));
  const form = visitor.locator(".inquiry-form");
  await form.locator('input[id$="-name"]').fill("모두 연습");
  await form.locator('input[id$="-phone"]').fill("010-0000-0000");
  await form.locator("textarea").fill("방문 예약 시간 문의");
  await form.locator("input[type=checkbox]").check();
  await form.locator(".inquiry-submit").click();
  await visitor.locator(".inquiry-received").waitFor();
  const repeated = visitor.waitForResponse(
    (r) => r.url().endsWith(endpoint) && r.request().postDataJSON().view,
  );
  await visitor.reload();
  assert.equal((await repeated).status(), 204);
  assert.equal(hits.filter((h) => h.view).at(-1).first, false);
  await button(p, "통계 새로고침").click();
  await stats.locator("dl").waitFor();
  assert.deepEqual(await stats.locator("dd").allTextContents(), ["1", "2", "1", "1"]);
  for (const width of widths) {
    await p.setViewportSize({ width, height: width < 700 ? 820 : 950 });
    await stats.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const m = await overlook(p);
    dimensions.push(m);
    assert.equal(m.extra, 0);
    if (width === 390 || width === 1440) await screen(p, "guided-stats-" + width);
  }
  checks.push("집계 기본 해제, 브라우저 1개 방문 2회 및 전화 1회와 실제 문의 1건 분리, 8개 너비 확인");
  step = "추적 거부와 해제";
  const optedOut = await pageFor(390, 844);
  await optedOut.addInitScript(() =>
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true }),
  );
  const track = [];
  optedOut.on("request", (r) => {
    if (r.url().endsWith(endpoint)) track.push(r.url());
  });
  await optedOut.goto("/" + slug);
  await pageReady(optedOut);
  await optedOut.waitForTimeout(1950);
  assert.equal(track.length, 0);
  await button(p, "통계 끄기").click();
  await button(p, "통계 켜기").waitFor();
  await visitor.reload();
  await pageReady(visitor);
  assert.equal(await visitor.locator("#modu-visitor").getAttribute("data-visits"), null);
  checks.push("비로그인 통계 읽기 거절, 추적 거부 브라우저 전송 없음, 집계 해제 후 방문 추적 제거");
  await record("guided-stats", { checks, dimensions, cards: { withPhoto, textOnly } });
} catch (e) {
  console.log(step, (await p.locator("body").innerText()).slice(-300));
  await screen(p, "_stats-fail");
  throw e;
} finally {
  await browser.close();
}
