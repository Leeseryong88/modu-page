// Test the public tutorial itself as well as the actual start button beside it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  auth,
  authenticate,
  base,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, saved, step } from "./editor-actions.mjs";
const timings = JSON.parse(await readFile("src/components/making-timings.json", "utf8"));
const args = process.argv.slice(2);
async function tour(size) {
  const [width] = size,
    device = width < 640 ? "phone" : "wide",
    { starts, duration } = timings[device];
  const ctx = await contextAt(size);
  const user = identity(),
    p = await ctx.newPage(),
    errors = [],
    creates = [],
    media = [];
  const click = async (l) => (width <= 768 ? l.tap() : l.click());
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (r) => {
    if (r.url().includes("/how-it-works/") && r.url().endsWith(".mp4")) media.push(new URL(r.url()).pathname);
    if (r.url() === base + "/api/site/start") creates.push(r.postDataJSON());
  });
  const section = p.locator("#how-it-works"),
    film = section.locator("video"),
    buttons = section.locator("ol button");
  const active = (i) => buttons.nth(i).and(p.locator("[aria-current=step]")).waitFor({ timeout: 5000 });
  const play = section.getByRole("button", { name: "재생", exact: true }),
    pause = section.getByRole("button", { name: "일시정지", exact: true });
  const move = async (i) => {
    await click(buttons.nth(i));
    await active(i);
  };
  const view = async () => {
    await p
      .locator("#making-screen")
      .evaluate((n) => n.scrollIntoView({ behavior: "instant", block: "center" }));
    await p.waitForTimeout(220);
  };
  try {
    await p.goto("/");
    await p.locator('.mp-caption [data-guide="example"]').waitFor();
    const menu = p.locator('#modu-menu a[href="/#how-it-works"]');
    if (!(await menu.isVisible())) await click(p.locator("button.modu-burger"));
    await click(menu);
    await p.waitForURL("**/#how-it-works");
    await p.waitForTimeout(420);
    assert.equal(await buttons.count(), 4);
    await active(0);
    await assertLayout(p, "tutorial " + width);
    for (const [i, file] of ["choose", "write", "photo", "preview"].entries()) {
      await move(i);
      await section.locator("picture img").evaluate((img) => img.decode());
      assert.equal(
        await section.locator("picture img").evaluate((img) => new URL(img.currentSrc).pathname),
        "/how-it-works/" + file + "-" + device + ".webp",
      );
      await assertLayout(p, "still " + i + " at " + width);
    }
    assert.deepEqual(media, [], "motion disabled by the operating system");
    await move(0);
    await view();
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await pause.waitFor();
    await p.waitForFunction(() => document.querySelector("#making-screen video")?.currentTime > 0.15);
    assert.ok(media.length && media.every((path) => path.endsWith("cafe-" + device + ".mp4")));
    assert.equal(await film.evaluate((v) => v.muted), true);
    assert.ok(Math.abs((await film.evaluate((v) => v.duration)) - duration) < 0.05);
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await play.waitFor();
    await view();
    await pause.waitFor();
    await click(pause);
    await play.waitFor();
    const stopped = await film.evaluate((v) => v.currentTime);
    await p.waitForTimeout(320);
    assert.equal(await film.evaluate((v) => v.currentTime), stopped);
    await play.press("Enter");
    await pause.waitFor();
    for (const i of [1, 2, 3]) {
      await move(i);
      await p.waitForFunction((t) => {
        const v = document.querySelector("#making-screen video");
        return !v.paused && !v.seeking && v.currentTime >= t - 0.03 && v.currentTime < t + 2;
      }, starts[i]);
      await p.waitForFunction(
        () => {
          const box = document.querySelector("#making-screen").getBoundingClientRect();
          return box.height > innerHeight || (box.bottom <= innerHeight + 1 && box.top >= -1);
        },
        undefined,
        { timeout: 3000 },
      );
      await assertLayout(p, "scene " + i);
      if (i === 2 && [320, 390, 768, 1440].includes(width)) {
        await p.waitForTimeout(device === "wide" ? 3250 : 2390);
        await capture(p, "making-" + width);
      }
    }
    await section.locator("input[type=range]").press("Home");
    await active(0);
    if ([390, 1440].includes(width)) {
      await click(section.getByRole("button", { name: "크게 보기", exact: true }));
      await section.getByRole("button", { name: "전체 화면 닫기" }).waitFor();
      assert.equal(await p.evaluate(() => document.fullscreenElement?.id), "making-screen");
      await click(section.getByRole("button", { name: "전체 화면 닫기" }));
      await section.getByRole("button", { name: "크게 보기" }).waitFor();
    }
    await view();
    await move(3);
    await view();
    const replay = section.getByRole("button", { name: "처음부터 다시 재생" });
    await replay.waitFor({ timeout: 15000 });
    await click(replay);
    await active(0);
    await pause.waitFor();
    await click(pause);
    assert.equal(await p.locator("#faq details").count(), 5);
    const commerce = p.locator("#faq details").filter({ hasText: "쇼핑몰을 만들거나" });
    await click(commerce.locator("summary"));
    assert.match(await commerce.locator("p").innerText(), /쇼핑몰 제작과 홈페이지 내 결제는 지원하지 않아요/);
    const address = p.locator("#faq details").filter({ hasText: "홈페이지 주소를 직접 정할 수 있나요?" });
    await click(address.locator("summary"));
    const answer = await address.locator("p").innerText();
    assert.match(answer, /‘my-cafe’.*‘\.ismypage\.com’.*my-cafe\.ismypage\.com/);
    assert.match(answer, /3~30자.*30일에 한 번/);
    const example = address.locator("p strong");
    assert.equal(await example.innerText(), "my-cafe.ismypage.com");
    // React can split the name and suffix into distinct inline text fragments.
    const lines = await example.evaluate((el) => new Set(Array.from(el.getClientRects(), (r) => r.top)).size);
    assert.equal(lines, 1, "address stays on one line");
    await assertLayout(p, "FAQ " + width);
    if ([390, 1440].includes(width)) {
      await p.locator("#faq").evaluate((n) => n.scrollIntoView({ behavior: "instant", block: "center" }));
      await capture(p, "faq-" + width);
    }
    assert.deepEqual(creates, []);
    const action = section.locator('[data-guide="example"]');
    assert.ok(
      decodeURIComponent(await action.getAttribute("href")).includes("example=cafe&guided=1&start=example"),
    );
    if ([390, 1440].includes(width)) {
      await click(action);
      await p.locator(".google-auth-button:enabled").waitFor();
      assert.deepEqual(creates, []);
      await authenticate(p, user);
      await p.locator('.studio[data-slide="hero"]').waitFor({ timeout: 80000 });
      await step(p, "hero");
      const template = { kind: "example", slug: "cafe" };
      assert.deepEqual(creates, [{ template, revision: 0, replaceDraft: false }]);
      const { uid } = await auth.getUserByEmail(user.email);
      await compareSource(await saved(p, uid, "hero"), template);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS making",
      width,
      "stills, chapters, pause, replay, seek, FAQ",
      creates.length ? "and cafe login" : "",
    );
  } catch (e) {
    await capture(p, "failed-making-" + width).catch(() => {});
    throw e;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
async function unavailableVideo() {
  const ctx = await contextAt([390, 844]);
  try {
    const p = await ctx.newPage();
    const sources = [];
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "connection", { value: { saveData: true } }),
    );
    await p.route("**/how-it-works/*.mp4", (r) => {
      sources.push(r.request().url());
      return r.abort();
    });
    await p.goto("/#how-it-works");
    await p.locator(".making-scenes button").nth(1).tap();
    await p.waitForTimeout(500);
    assert.equal(sources.length, 0, "Data Saver must wait for an explicit play action");
    await p.locator(".making-controls").getByRole("button", { name: "재생", exact: true }).tap();
    await p.locator(".making-controls [role=status]").waitFor();
    assert.ok(sources.length > 0);
    for (const item of ["photo", "preview"]) {
      await p
        .locator(".making-scenes button")
        .nth(item === "photo" ? 2 : 3)
        .tap();
      const path = await p.locator(".making-frame img").evaluate(async (img) => {
        await img.decode();
        return img.currentSrc;
      });
      assert.ok(path.endsWith(item + "-phone.webp"));
      await assertLayout(p, "offline film " + item);
    }
    console.log("PASS making reduced data, offline video, chapter stills");
  } finally {
    await ctx.close();
  }
}
try {
  if (!args.length || args.includes("fallback")) await unavailableVideo();
  for (const size of sizes) if (!args.length || args.includes(String(size[0]))) await tour(size);
} finally {
  await closeQA();
}
