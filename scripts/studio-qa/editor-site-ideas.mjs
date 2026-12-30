// Local example pages only. QR decoding uses pixels, never a network request.
import assert from "node:assert/strict";
import sharp from "sharp";
import jsQR from "jsqr";
import {
  auth,
  authenticate,
  base,
  catalog,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, saved, step } from "./editor-actions.mjs";
import { ideaIssues } from "./editor-idea-layout.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

const options = process.argv.slice(2);
const slugs = ["photographer", "interior", "workshop", "portfolio"];
for (const slug of slugs) assert.ok(catalog.galleryExamples.some((item) => item.slug === slug));
const sampleUrl = "https://www.ismypage.com/examples/interior";
async function decode(link) {
  const image = await link.screenshot({ animations: "disabled" });
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(
    jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data,
    sampleUrl,
    "printed QR destination",
  );
}

async function check(size) {
  const [width] = size,
    ctx = await contextAt(size, undefined, width < 600 ? 2 : 1),
    p = await ctx.newPage();
  const click = (loc) => (width <= 768 ? loc.tap() : loc.click());
  const errors = [],
    requests = [],
    starts = [];
  let stage = "entry";
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
  p.on("response", (r) => {
    if (r.url().startsWith(base + "/images/") && !r.ok()) requests.push(r.status());
  });
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/start") starts.push(r.method());
  });
  try {
    await p.goto("/");
    await p.waitForLoadState("networkidle");
    const menu = p.locator(".modu-burger");
    if (await menu.isVisible()) await click(menu);
    const link = p.locator("#modu-menu a[href='/use-cases']");
    assert.equal(await link.innerText(), "활용 사례");
    await click(link);
    await p.waitForURL("**/use-cases");
    await p.locator("main [data-case=photographer]").waitFor();
    assert.equal(await link.getAttribute("aria-current"), "page");
    await assertLayout(p, "ideas header");
    const main = p.locator("main");
    assert.deepEqual(await p.evaluate(ideaIssues), []);
    assert.doesNotMatch(await main.innerText(), /더 많은 활용|안내 문구 예시|문구 복사|QR 저장/);
    assert.match(await main.locator("h1").innerText(), /새 고객을 만나세요/);
    assert.equal(await main.locator("h2").count(), 3);
    for (const slug of slugs) {
      stage = slug;
      const panel = main.locator('[data-case="' + slug + '"]');
      await panel.scrollIntoViewIfNeeded();
      assert.ok(await panel.isVisible());
      const description = await panel.locator("p").innerText();
      assert.ok(description.length < 75);
      const url = decodeURIComponent(await panel.locator("a[data-guide=example]").getAttribute("href"));
      assert.ok(url.includes("/dashboard/editor?example=" + slug + "&guided=1&start=example"), slug);
      const preview = panel.locator("a[aria-label]").filter({ hasText: "예시 보기" });
      assert.equal(await preview.getAttribute("href"), "/examples/" + slug);
      if ([390, 1440].includes(width)) {
        await panel.screenshot({
          path: ".local/modu-qa/editor/story-" + slug + "-" + width + ".jpg",
          quality: 90,
          animations: "disabled",
        });
      }
    }
    if ([320, 390, 768, 1440].includes(width)) {
      stage = "accessibility";
      assert.deepEqual(await accessibilityIssues(p), []);
    }
    stage = "printed card";
    const card = main.locator("[data-case=interior] a:has(img)");
    await decode(card);
    if (width >= 1024) {
      await card.focus();
      await p.keyboard.press("Enter");
    } else await click(card);
    await p.waitForURL("**/examples/interior");
    await p.locator(".business-site").waitFor();
    assert.deepEqual([errors, requests, starts], [[], [], []]);
    console.log("PASS stories", width, "four scenes, links, QR, no instructions, no draft");
  } catch (e) {
    console.error("FAIL ideas", width, stage, String(e).slice(0, 650));
    await capture(p, "failed-ideas-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
  }
}

async function enter(slug, size) {
  const ctx = await contextAt(size),
    p = await ctx.newPage(),
    user = identity(),
    requests = [];
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/start") requests.push(r.postDataJSON());
  });
  try {
    await p.goto("/use-cases");
    await p.waitForLoadState("networkidle");
    const click = (loc) => (size[0] <= 768 ? loc.tap() : loc.click());
    const scope = p.locator('[data-case="' + slug + '"]');
    await click(scope.locator("a[data-guide=example]"));
    await p.locator(".google-auth-button:enabled").waitFor();
    assert.deepEqual(requests, []);
    await authenticate(p, user);
    await p.locator('.studio[data-slide="hero"]').waitFor({ timeout: 80000 });
    await step(p, "hero");
    const template = { kind: "example", slug };
    assert.deepEqual(requests, [{ template, revision: 0, replaceDraft: false }]);
    const { uid } = await auth.getUserByEmail(user.email);
    await compareSource(await saved(p, uid, "hero"), template);
    if (slug === "portfolio" || slug === "interior") {
      await go(p, "menu");
      await field(p, "name", "지켜야 할 내 작업");
      await go(p, "hero");
      const before = await saved(p, uid, "hero");
      assert.equal(before.draft.name, "지켜야 할 내 작업");
      await p.goto("/use-cases");
      await p.locator('.modu-account a[href="/dashboard"]').waitFor();
      await click(p.locator("[data-case=workshop] a[data-guide=example]"));
      await click(p.getByRole("button", { name: "기존 초안과 비교", exact: true }));
      await p.locator(".site-example-dialog-heading").filter({ hasText: before.draft.name }).waitFor();
      await click(p.getByRole("button", { name: "기존 초안 유지", exact: true }));
      await step(p, "hero");
      assert.equal(requests.length, 1);
      assert.deepEqual((await saved(p, uid)).draft, before.draft);
      console.log("PASS preserve existing", slug, size[0]);
    }
    console.log("PASS usage start", slug, size[0], "login, consent, exact content");
  } catch (e) {
    console.error("FAIL usage start", slug, size[0], String(e).slice(0, 320));
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}

try {
  for (const size of sizes) if (!options.length || options.includes(String(size[0]))) await check(size);
  for (const [i, slug] of slugs.entries()) {
    if (!options.length || options.includes("all-starts") || options.includes(slug))
      await enter(slug, sizes[[2, 7, 4, 0][i]]);
  }
} finally {
  await closeQA();
}
