// Film the actual home and editor in the isolated QA app. The sole overlay is
// the cursor: all target geometry and clicks come from the running document.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { base, authenticate, contextAt, identity, cleanup, closeQA } from "./editor-fixtures.mjs";
import { step, saved } from "./editor-actions.mjs";

const phone = process.argv.includes("--phone");
const size = phone ? [390, 760] : [1280, 768],
  [width, height] = size;
const device = phone ? "phone" : "wide",
  fps = 30;
const output = ".local/modu-qa/making";
await mkdir(output, { recursive: true });
const user = identity(),
  ctx = await contextAt(size, undefined, phone ? 2 : 1),
  page = await ctx.newPage();
let pointer = { x: width * 0.3, y: height * 0.53 };
let frames = [];
const ease = (t) => t * t * (3 - 2 * t);

async function frame(count = 1, { pulse = 0, focus, show = 1 } = {}) {
  await page.evaluate(
    ({ x, y, phone, pulse, focus, show }) => {
      let mark = document.querySelector("#capture-pointer");
      if (!mark) {
        mark = document.createElement("div");
        mark.id = "capture-pointer";
        mark.setAttribute("aria-hidden", "true");
        mark.style.cssText = "position:fixed;pointer-events:none;inset:0;z-index:2147483647;overflow:hidden";
        for (let i = 0; i < 3; i++) mark.append(document.createElement("div"));
        document.body.append(mark);
      }
      const [box, ripple, arrow] = mark.children;
      const base = "position:absolute;pointer-events:none;box-sizing:border-box;";
      box.style.cssText = focus
        ? base +
          "left:" +
          (focus.x - 3) +
          "px;top:" +
          (focus.y - 3) +
          "px;width:" +
          (focus.width + 6) +
          "px;height:" +
          (focus.height + 6) +
          "px;border-radius:11px;box-shadow:0 0 0 3px #fc5424,0 0 0 6px #fff8;opacity:" +
          show
        : "display:none";
      const diameter = (phone ? 29 : 42) + (phone ? 48 : 64) * pulse;
      ripple.style.cssText =
        base +
        "left:" +
        x +
        "px;top:" +
        y +
        "px;transform:translate(-50%,-50%);border-radius:50%;width:" +
        diameter +
        "px;height:" +
        diameter +
        "px;opacity:" +
        (1 - pulse) * show +
        ";background:" +
        (pulse ? "#ff602e52" : "#ff602e28") +
        ";border:" +
        (pulse ? "4px solid #fc5424" : phone ? "2px solid #fc5424" : "1px solid #fa4d1d66") +
        ";box-shadow:0 0 0 1px #fff7";
      if (!phone) {
        arrow.style.cssText =
          base +
          "filter:drop-shadow(0 2px 2px #1117);left:" +
          (x - 3) +
          "px;top:" +
          (y - 3) +
          "px;transform-origin:3px 3px;transform:scale(" +
          (1 - (pulse ? Math.max(0, 0.18 - 0.42 * pulse) : 0)) +
          ");opacity:" +
          show;
        if (!arrow.childElementCount)
          arrow.innerHTML =
            '<svg width="33" height="39" viewBox="0 0 33 39"><path fill="#191919" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" d="M3 3L29 21L18 22L25 34L18 37L12 24L4 32Z"/></svg>';
      }
    },
    { ...pointer, phone, pulse, focus, show },
  );
  const still = await page.screenshot({ type: "png", caret: "initial" });
  frames.push({ still, count });
}
async function poster(name) {
  await sharp(frames.at(-1).still)
    .webp({ quality: 89 })
    .toFile(output + "/" + name + "-" + device + ".webp");
}
async function clip(name) {
  const ff = spawn(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      String(fps),
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-i",
      "pipe:0",
      "-an",
      "-c:v",
      "libx264",
      "-crf",
      "18",
      "-preset",
      "slow",
      "-threads",
      "2",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      output + "/" + name + "-" + device + ".mp4",
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const done = once(ff, "close");
  for (const { still, count } of frames)
    for (let i = 0; i < count; i++) if (!ff.stdin.write(still)) await once(ff.stdin, "drain");
  ff.stdin.end();
  assert.equal((await done)[0], 0);
  console.log(name, device, frames.reduce((total, f) => total + f.count, 0) + " frames");
  frames = [];
}
async function settle() {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(450);
  await page.evaluate(() =>
    Promise.all(
      [...document.images]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.top < innerHeight && r.bottom >= 0 && r.right >= 0 && r.left < innerWidth && r.width > 0;
        })
        .map((el) => el.decode().catch(() => {})),
    ),
  );
}
async function aim(target, { rx = 0.63, ry = 0.56, posterName, outline = true } = {}) {
  await target.waitFor();
  const rect = await target.boundingBox();
  assert(
    rect &&
      rect.x >= 0 &&
      rect.y >= 0 &&
      rect.x + rect.width <= width + 1 &&
      rect.y + rect.height <= height + 1,
    JSON.stringify(rect),
  );
  const dest = { x: Math.round(rect.x + rect.width * rx), y: Math.round(rect.y + rect.height * ry) };
  assert(
    await target.evaluate((el, at) => el.contains(document.elementFromPoint(at.x, at.y)), dest),
    "Unreachable " + target,
  );
  const start = pointer;
  const distance = Math.hypot(dest.x - start.x, dest.y - start.y);
  const f = phone ? 7 : Math.max(15, Math.min(31, Math.round(12 + distance / 32)));
  for (let i = 1; i <= f; i++) {
    const k = ease(i / f),
      h = Math.sin(Math.PI * k) * Math.min(32, distance / 9);
    pointer = phone
      ? dest
      : { x: start.x * (1 - k) + dest.x * k + h * 0.43, y: start.y * (1 - k) + dest.y * k - h };
    if (!phone) await page.mouse.move(pointer.x, pointer.y);
    await frame(1, { show: phone ? k : 1 });
  }
  const focus = outline ? rect : null;
  await frame(11, { focus });
  if (posterName) await poster(posterName);
  for (let i = 1; i <= 8; i++) await frame(1, { focus, pulse: i / 10 });
  if (phone) await page.touchscreen.tap(dest.x, dest.y);
  else await page.mouse.click(dest.x, dest.y);
}
async function rest(count = 20) {
  await frame(count, { show: phone ? 0 : 1 });
}
try {
  const login = await ctx.newPage();
  await login.goto("/login?next=%2Fdashboard");
  await authenticate(login, user);
  await login.locator(".manager-frame").waitFor({ timeout: 60000 });
  await login.close();
  await page.goto(base + "/");
  await page.locator('.modu-account a[href="/dashboard"]').first().waitFor({ state: "attached" });
  const choose = page.locator(".mp-designs button").filter({ hasText: "카페" });
  const start = page.locator(".mp-caption [data-guide=example]");
  await start.evaluate((n) => n.scrollIntoView({ behavior: "instant", block: "end" }));
  await page.evaluate(() => window.scrollBy({ top: 15, behavior: "instant" }));
  await settle();
  await rest(17);
  await aim(choose, { rx: 0.78 });
  await page.locator(".mp-designs [aria-pressed=true]").filter({ hasText: "카페" }).waitFor();
  await settle();
  await rest(27);
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url() === base + "/api/site/start", { timeout: 80000 }),
    aim(start, { posterName: "choose", rx: 0.8 }),
  ]);
  assert(res.ok());
  const site = await res.json();
  assert.equal(site.draft.name, "모로커피");
  await step(page, "hero");
  const work = page.locator(".work-canvas"),
    title = work.locator("[data-path=heroTitle]").first();
  await settle();
  await rest(36);
  await clip("choose");

  await rest(8);
  await aim(title, { rx: phone ? 0.31 : 0.32, posterName: "write" });
  const input = work.locator(".canvas-writing textarea");
  await input.waitFor();
  await rest(13);
  const text = "모로의 아침";
  for (const letter of text) {
    await page.keyboard.insertText(letter);
    await frame(letter === " " ? 4 : 7, { show: 0 });
  }
  assert.equal(await input.inputValue(), text);
  await frame(16, { show: 0 });
  await aim(page.locator(".write-done").first());
  await input.waitFor({ state: "hidden" });
  await rest(31);
  await clip("write");

  await rest(7);
  const change = work.locator(".slide-change-photo");
  const before = await work.locator("img").first().getAttribute("src");
  await aim(change, { rx: 0.73 });
  await page.locator(".sidebar-body .library-upload").waitFor();
  const chosen = page.locator('button[aria-label^="보관함 사진"]').nth(1);
  await chosen.scrollIntoViewIfNeeded();
  await settle();
  await rest(25);
  await aim(chosen, { posterName: "photo" });
  await page.locator(".library-upload").waitFor({ state: "hidden" });
  await saved(page, site.ownerId, "hero");
  await settle();
  assert.notEqual(await work.locator("img").first().getAttribute("src"), before);
  await rest(39);
  await clip("photo");

  await rest(8);
  await aim(page.locator(".work-bar .button"));
  await page.locator(".studio[data-full-preview]").waitFor();
  await work.getByText(text, { exact: true }).first().waitFor();
  await settle();
  await rest(42);
  const distance = await work.evaluate((el) =>
    Math.min(el.scrollHeight - el.clientHeight, el.clientHeight * 0.78),
  );
  assert(distance > 190);
  for (let i = 1; i <= 49; i++) {
    await work.evaluate((el, top) => el.scrollTo({ top, behavior: "instant" }), distance * ease(i / 49));
    await frame(1, { show: phone ? 0 : Math.max(0, 1 - i / 8) });
  }
  await frame(24, { show: 0 });
  // Finish on the visitor's view of the title and photo the viewer just changed.
  for (let i = 1; i <= 44; i++) {
    await work.evaluate(
      (el, top) => el.scrollTo({ top, behavior: "instant" }),
      distance * (1 - ease(i / 44)),
    );
    await frame(1, { show: 0 });
  }
  await frame(48, { show: 0 });
  await poster("preview");
  await clip("preview");
} catch (err) {
  await writeFile(output + "/failed-" + device + ".png", await page.screenshot());
  throw err;
} finally {
  await ctx.close();
  await cleanup(user);
  await closeQA();
}
