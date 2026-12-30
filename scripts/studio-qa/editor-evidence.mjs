// Reproduce the walkthrough screenshots and check a wide range of viewport
// sizes without capturing login screens, generated account IDs or user data.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  authenticate,
  base,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
  out,
  photos,
  sizes,
} from "./editor-fixtures.mjs";
import {
  openMap,
  closeMap,
  assertLayout,
  capture,
  field,
  go,
  saved,
  step,
  upload,
} from "./editor-actions.mjs";

const dir = out + "/walkthrough";
await mkdir(dir, { recursive: true });

async function shot(p, name) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    // Wait only on in-view assets. Do not replace lazy-loading or the images.
    const visible = [...document.images].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.height && r.bottom >= 0 && r.top <= innerHeight;
    });
    await Promise.all(visible.map((el) => el.decode()));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await assertLayout(p, name);
  await capture(p, name, dir);
  console.log("capture", name);
}

async function start(p, trigger, choice) {
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start", { timeout: 60000 }),
    trigger.click(),
  ]);
  assert.equal(response.status(), 200);
  const site = await response.json();
  await step(p, "hero");
  await compareSource(site, choice);
  return site;
}

async function findOverflow(p) {
  return p.evaluate(() => {
    const hidden = [];
    for (const el of document.querySelectorAll(
      ".work-canvas :is([data-part] h1,[data-part] h2,[data-part] h3,.fo-brand,.pc-tagline,.business-tagline,[data-menu],.fo-details p),.sidebar-body :is(h2,p,summary),.gs-bottom button",
    )) {
      if (!el.clientWidth || el.closest(".go-sheet")) continue;
      // Some fonts draw beyond their CSS line box. Ink that remains visible
      // is fine. Fail when a container actually clips text or overflows sideways.
      const style = getComputedStyle(el);
      const clipped = /hidden|clip/.test(style.overflowY) && el.scrollHeight - el.clientHeight > 3;
      if (el.scrollWidth - el.clientWidth > 2 || clipped)
        hidden.push([
          el.dataset.menu || el.dataset.path || el.tagName,
          el.clientWidth,
          el.scrollWidth,
          el.clientHeight,
          el.scrollHeight,
        ]);
    }
    return hidden;
  });
}

async function cafe(p, user) {
  await p.goto("/examples");
  const btn = p.locator('[data-example="cafe"] .gx-cover');
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await p.locator(".site-example-dialog-body .business-site").waitFor();
  await p.locator(".site-example-dialog .example-use").click();
  await authenticate(p, user);
  const startButton = p.locator(".ts-decision .button").last();
  await startButton.waitFor();
  await shot(p, "confirm");
  const { ownerId, draft } = await start(p, startButton, { kind: "example", slug: "cafe" });
  await shot(p, "overview");
  const map = await openMap(p);
  await map.locator('[data-rename="hero"]').click();
  await shot(p, "map");
  await map.locator(".strip-done").click();
  await go(p, "menu");
  const name = "오전의 정원";
  await field(p, "name", name);
  const change = await saved(p, ownerId);
  assert.deepEqual(change.draft, { ...draft, name });
  await go(p, "hero");
  await saved(p, ownerId, "hero");
  assert.equal(await p.locator(".work-canvas h1").textContent(), name);
  await shot(p, "after-name");
  await field(p, "menu.services", "커피와 빵");
  await go(p, "hero");
  await field(p, "tagline", "매일 아침, 갓 구운 빵과 커피를 준비해요.");
  await saved(p, ownerId);
  await shot(p, "hero");
  await go(p, "services");
  await field(p, "services.0.title", "오늘의 커피");
  await field(p, "services.0.meta", "4,500원");
  await saved(p, ownerId);
  await shot(p, "services");
  await go(p, "projects");
  const image = photos.findIndex((path) => path.endsWith("/bread-1.webp"));
  assert.ok(image >= 0);
  const picture = p.locator(
    '.work-canvas [data-part="projects"] [data-picture="project:' + draft.projects[0].id + '"]',
  );
  const copy = await upload(p, picture.first(), image);
  await field(p, "projects.0.title", "아침에 구운 빵");
  const gallery = await saved(p, ownerId);
  assert.deepEqual(gallery.draft.projects[0].image, copy);
  assert.deepEqual(gallery.draft.projects.slice(1), draft.projects.slice(1));
  await go(p, "about");
  await go(p, "contact");
  await go(p, "review");
  await saved(p, ownerId);
  await shot(p, "review");
  await go(p, "hero");
  await field(p, "name", "지구를위해함께다시쓰는아주길고소중한우리동네커피협동조합");
  await field(
    p,
    "heroTitle",
    "매일 아침 이웃과 함께 직접 구운 빵을 나누어 먹는 따뜻한 마을 카페의 계절 소식",
  );
  await saved(p, ownerId);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.locator(".work-bar .button").click();
    await p.locator(".studio[data-full-preview]").waitFor();
    const device = width < 768 ? "모바일" : width < 1024 ? "태블릿" : "데스크톱";
    await p.getByRole("button", { name: device + " 화면", exact: true }).click();
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await assertLayout(p, "long name " + width);
    const overflow = await findOverflow(p);
    if (overflow.length) process.exitCode = 1;
    console.log("long name", width, JSON.stringify(overflow));
    if (overflow.length || width === 320 || width === 1440) await capture(p, "long-" + width, dir);
    await p.locator(".work-bar .button").click();
    await step(p, "hero");
  }
}

async function academy(p, user) {
  await p.goto("/");
  await p.locator(".mp-intro .mp-cta").click();
  await authenticate(p, user);
  const search = p.locator(".cg-search input");
  await search.fill("영어 강사");
  await shot(p, "industry");
  const choice = { kind: "industry", title: "영어학원", specialty: "영어 강사" };
  const { ownerId } = await start(p, p.locator('[data-template="영어학원"]'), choice);
  await openMap(p);
  await shot(p, "phone-overview");
  await closeMap(p);
  await go(p, "menu");
  await field(p, "name", "천천히 읽는 영어교실");
  await saved(p, ownerId);
  await shot(p, "phone-menu");
  await go(p, "hero");
  await saved(p, ownerId);
  await shot(p, "phone-hero");
  await p.locator(".gs-jump").click();
  await p.locator(".gs-dialog").waitFor();
  await shot(p, "phone-jump");
  await p.locator('.gs-dialog [data-step="schedule"]').click();
  await step(p, "schedule");
  await saved(p, ownerId);
  await shot(p, "phone-calendar");
  await go(p, "projects");
  await saved(p, ownerId);
  await shot(p, "phone-photos");
  await go(p, "hero", false);
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole("button", { name: "데스크톱 화면", exact: true }).click();
  await saved(p, ownerId);
  await shot(p, "academy");
}

try {
  for (const [name, job, size] of [
    ["cafe", cafe, [1440, 900]],
    ["academy", academy, [390, 844]],
  ]) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue;
    const ctx = await contextAt(size);
    const p = await ctx.newPage();
    const user = identity();
    try {
      await job(p, user);
    } catch (e) {
      process.exitCode = 1;
      console.log(
        name,
        e.message.slice(0, 410),
        e.stack
          ?.split("\n")
          .filter((s) => s.includes("studio-qa/"))
          .slice(0, 2),
      );
    } finally {
      await ctx.close();
      await cleanup(user);
      console.log("cleaned", name);
    }
  }
} finally {
  await closeQA();
}
