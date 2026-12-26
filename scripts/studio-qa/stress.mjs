import { browser, pageFor, screen, login, errors } from "./session.mjs";
import {
  button,
  field,
  action,
  order,
  publish,
  pageReady,
  record,
  stored,
  overlook,
  checkNav,
  waitVisiblePhotos,
  widths,
} from "./actions.mjs";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";

const id = "many-" + Date.now().toString(36);
const p = await pageFor(),
  v = await pageFor(320, 720);
const checks = [],
  layouts = [];
let stage = "시작";
async function visitor() {
  await v.goto("/" + id);
  await v.locator(".fo-page").waitFor();
  await v.evaluate(() => document.fonts.ready);
}
try {
  await login(p, "/dashboard/editor", id);
  await p.locator(".start-empty").click();
  await field(p, "name").fill("수");
  await field(p, "tagline").fill("봄");
  await field(p, "industry").selectOption("기타");
  await p.getByLabel("사진 없이 글로 시작하기").check();
  await p.locator(".cp-select select").selectOption("contact");
  for (let i = 0; i < 3; i++) {
    await button(p, "외부 링크 추가").click();
    await field(p, "links." + i + ".label").fill(["프로필 소개", "외부 예약 365", "Photos and music"][i]);
    await field(p, "links." + i + ".url").fill("https://example.test/path/" + i);
  }
  const bare = await publish(p, id);
  assert.equal(bare.published.textCover, true);
  await visitor();
  assert.equal(await v.locator(".fo-page img").count(), 0);
  assert.equal(await v.locator("[data-part]").count(), 2);
  assert.equal(await v.locator(".fo-details a").count(), 3);
  layouts.push({ phase: "only-text", ...(await overlook(v)) });
  await screen(v, "stress-text");
  checks.push("글 중심 표지·사진 0장·제목과 설명 1자·표지와 문의 2개 영역·외부 링크 3개");
  stage = "실패·재시도";
  await p.locator(".cp-select select").selectOption("hero");
  await p.locator('[data-placement="hero"]').click();
  await p.route("**/api/media/upload", (r) => r.fulfill({ status: 503, json: { error: "테스트용 전송 실패" } }), {
    times: 1,
  });
  await p.locator(".library-upload input").setInputFiles("public/images/examples-expanded/chef-1.webp");
  await p.locator(".library-errors").waitFor();
  assert.equal(await p.locator(".pc-live .pc-image").count(), 0);
  await screen(p, "stress-upload-retry");
  await button(p, "미등록 1장 다시 시도").click();
  await pageReady(p);
  const files = await readdir("public/images/examples-expanded");
  const images = await Promise.all(
    files
      .filter((n) => n.endsWith(".webp"))
      .map(async (name) => {
        const path = "public/images/examples-expanded/" + name;
        const { width, height } = await sharp(path).metadata();
        return { path, width, height };
      }),
  );
  const landscape = images.find((img) => img.width > img.height);
  assert(landscape);
  const source = await readFile(landscape.path);
  const drag = await p.evaluateHandle((encoded) => {
    const files = new DataTransfer();
    const photo = new File([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], "dropped.webp", {
      type: "image/webp",
    });
    files.items.add(photo);
    return files;
  }, source.toString("base64"));
  const target = p.locator(".pc-live .pc-visual");
  const before = await target.locator("img").getAttribute("src");
  await target.dispatchEvent("dragover", { dataTransfer: drag });
  await target.dispatchEvent("drop", { dataTransfer: drag });
  await p.waitForFunction(
    (old) => document.querySelector(".work-canvas .pc-image")?.getAttribute("src") !== old,
    before,
  );
  await drag.dispose();
  await stored(p);
  const one = await publish(p, id);
  assert(one.published.hero?.id);
  await visitor();
  await pageReady(v);
  assert.equal(await v.locator(".fo-page img").count(), 1);
  await screen(v, "stress-one");
  checks.push("첫 업로드 503 주입, 원상 유지와 재시도, 파일 끌어 놓기, 사진 1장 재공개");
  stage = "긴 내용과 반복 섹션";
  const longName = "봄을기록하는PhotoStudio2027서울서울서울서울서울".slice(0, 30);
  const longLine = "사진가Photographer2027공간기록".repeat(5).slice(0, 80);
  const longText = "조용히 쌓인 빛과 계절에 대한 작업. Studio 2027 서울과 부산에서 전시 공유합니다. "
    .repeat(30)
    .slice(0, 1000)
    .trim();
  await field(p, "name").fill(longName);
  await field(p, "tagline").fill(longLine);
  await p.locator(".cp-select select").selectOption("about");
  await field(p, "about").fill(longText);
  for (let i = 0; i < 12; i++) {
    await action(p, "페이지 구성");
    const about = p.locator("#arrange-about");
    await about.locator("[aria-expanded]").click();
    await button(about, "복제").click();
    await field(p, "about").fill("자세한 소개 " + (i + 1));
  }
  await action(p, "보관함");
  stage = "31장 사진";
  const set = await Promise.all(
    Array.from({ length: 31 }, async (_, i) => {
      const file = images[i % images.length];
      const buffer = await sharp(file.path)
        .resize(i % 2 ? { width: 360, height: 540 } : { width: 600, height: 400 })
        .webp({ quality: 82 })
        .toBuffer();
      return { name: "studio-" + (i + 1) + ".webp", mimeType: "image/webp", buffer };
    }),
  );
  await p.locator(".library-upload input").setInputFiles(set);
  await p.locator(".upload-progress").waitFor();
  await p.locator(".upload-progress").waitFor({ state: "detached", timeout: 100000 });
  assert.equal(await p.locator(".library-errors").count(), 0);
  assert.equal(await p.locator(".work-canvas .fo-works .fo-frame").count(), 31);
  await stored(p);
  await action(p, "글과 사진");
  await p.locator(".cp-select select").selectOption("projects");
  const frames = p.locator(".work-canvas .fo-works img");
  const a = await frames.nth(0).getAttribute("src");
  await p.locator(".content-panel .cp-row summary").first().click();
  await button(p, "1번째 항목 아래로").click();
  assert.equal(await frames.nth(1).getAttribute("src"), a);
  p.once("dialog", (d) => d.accept());
  await button(p, "2번째 항목 삭제").click();
  assert.equal(await frames.count(), 30);
  await button(p, "실행 취소").click();
  assert.equal(await frames.count(), 31);
  assert.equal(await frames.nth(1).getAttribute("src"), a);
  await p.locator(".cp-select select").selectOption("about");
  await p.locator('[data-placement="about"]').click();
  await p.locator(".library-grid button").first().click();
  await p.locator('[data-placement="about"] img').waitFor();
  await stored(p);
  const count = (await order(p)).length;
  assert(count >= 15);
  await screen(p, "stress-many-editor");
  const many = await publish(p, id);
  assert.equal(many.published.projects.length, 31);
  assert.equal(many.published.about, longText);
  assert.equal(many.published.name, longName);
  assert.equal(many.published.tagline, longLine);
  assert.equal(many.published.blocks.length, 12);
  assert(many.published.projects.some((row) => row.image.height > row.image.width));
  assert(many.published.projects.some((row) => row.image.height < row.image.width));
  assert(many.published.sectionPhotos.about);
  checks.push(
    "긴 이름 30자·한 줄 소개 80자·소개 " + longText.length + "자, 한영 숫자 혼합, " + count + "개 섹션",
    "31장 일괄 등록, 세로·가로, 순서 변경·삭제와 복원, 보관함 재사용",
  );
  stage = "대용량 방문자";
  await visitor();
  await pageReady(v);
  assert.equal(await v.locator("[data-part]").count(), count);
  for (const width of widths) {
    await v.setViewportSize({ width, height: width <= 430 ? 812 : 900 });
    await waitVisiblePhotos(v);
    layouts.push({ phase: "many", ...(await overlook(v)) });
    if (width === 320 || width === 1440) await screen(v, "stress-" + width);
  }
  await v.setViewportSize({ width: 390, height: 844 });
  await checkNav(v);
  await v.locator(".fo-toggle").click();
  await v.locator('.fo-open a[href="#projects"]').click();
  await v.waitForTimeout(850);
  const publicPhotos = v.locator(".fo-works .fo-frame");
  assert.equal(await publicPhotos.count(), 12);
  await v.locator(".gallery-more").click();
  assert.equal(await publicPhotos.count(), 24);
  await v.locator(".gallery-more").click();
  assert.equal(await publicPhotos.count(), 31);
  await publicPhotos.last().click();
  await v.locator(".lightbox img").evaluate((i) => i.decode());
  await v.keyboard.press("ArrowRight");
  assert.match(await v.locator(".lightbox-controls").innerText(), /1\s*\/\s*31/);
  await v.keyboard.press("Escape");
  await v.locator(".lightbox").waitFor({ state: "detached" });
  assert.equal(await publicPhotos.last().evaluate((el) => el === document.activeElement), true);
  checks.push("긴 메뉴 스크롤·앵커·사진 12→24→31장·확대 보기·키보드·초점 복귀");
  await record("scenario-d", { id, checks, layouts, errors });
} catch (e) {
  console.log("failed", stage, (await p.locator("body").innerText()).slice(0, 350));
  await screen(p, "_stress-fail");
  await screen(v, "_stress-fail-v");
  throw e;
} finally {
  await browser.close();
}
