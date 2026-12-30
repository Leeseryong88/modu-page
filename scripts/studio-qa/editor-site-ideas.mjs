// Local example pages only. QR decoding uses pixels, never a network request.
import assert from "node:assert/strict";
import sharp from "sharp";
import jsQR from "jsqr";
import {
  auth,
  base,
  begin,
  catalog,
  cleanup,
  closeQA,
  contextAt,
  db,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, saved } from "./editor-actions.mjs";
import { ideaIssues } from "./editor-idea-layout.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

const options = process.argv.slice(2);
for (const option of options)
  assert.ok(
    sizes.some(([width]) => String(width) === option),
    `Unknown test width: ${option}`,
  );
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
    if (r.url().startsWith(base + "/api/") && r.method() === "POST") starts.push(new URL(r.url()).pathname);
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
    const startUrl = p.url();
    const dialog = p.locator(".site-example-dialog");
    assert.doesNotMatch(
      await main.innerText(),
      /더 많은 활용|안내 문구 예시|문구 복사|QR 저장|예시 보기|이 예시로 시작/,
    );
    assert.equal(await main.locator("button").count(), 3);
    assert.match(await main.locator("h1").innerText(), /새 고객을 만나세요/);
    assert.equal(await main.locator("h2").count(), 3);
    const audit = [320, 390, 768, 1440].includes(width);
    if (audit) assert.deepEqual(await accessibilityIssues(p), []);
    for (const slug of slugs) {
      stage = slug;
      const panel = main.locator('[data-case="' + slug + '"]');
      await panel.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      assert.ok(await panel.isVisible());
      assert.ok((await panel.locator("p").innerText()).length < 75);
      if ([390, 1440].includes(width)) {
        await panel.screenshot({
          path: ".local/modu-qa/editor/story-" + slug + "-" + width + ".jpg",
          quality: 90,
          animations: "disabled",
        });
      }
      if (slug === "photographer") {
        const box = await panel.locator("img").boundingBox();
        const pos = [box.x + box.width * 0.8, box.y + box.height * 0.38];
        if (width <= 768) await p.touchscreen.tap(...pos);
        else await p.mouse.click(...pos);
        await click(panel.locator("h1"));
        assert.equal(await dialog.count(), 0);
        assert.equal(p.url(), startUrl);
        continue;
      }
      const trigger = panel.locator('button[aria-haspopup="dialog"]');
      const card = panel.locator("[data-printed-card]");
      if (slug === "interior") await decode(card);
      await trigger.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const top = await p.evaluate(() => scrollY);
      if (slug === "portfolio" && width >= 1024) {
        await trigger.focus();
        await p.keyboard.press("Enter");
      } else if (slug === "interior") await click(card);
      else await click(trigger.locator("img").first());
      const body = dialog.locator(".site-example-dialog-body");
      await body.locator(".business-site.is-preview").waitFor();
      assert.equal(p.url(), startUrl);
      assert.equal(await trigger.getAttribute("aria-expanded"), "true");
      const name = catalog.galleryExamples.find((item) => item.slug === slug).content.name;
      assert.ok((await dialog.getByRole("heading", { level: 2 }).first().innerText()).includes(name), name);
      assert.equal(await dialog.locator("[data-guide], .example-use, .example-try").count(), 0);
      assert.doesNotMatch(await dialog.innerText(), /이 예시로 시작하기|예시 보기/);
      const close = dialog.locator(".dialog-close");
      assert.ok(await close.isVisible());
      assert.ok(
        await body.evaluate(
          (el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1,
        ),
      );
      await assertLayout(p, "modal " + slug);
      if (audit) {
        const issues = await accessibilityIssues(p);
        assert.deepEqual(
          issues.map((v) => [v.id, v.nodes[0]?.target]),
          [],
        );
      }
      if ([390, 1440].includes(width)) await capture(p, "story-preview-" + slug + "-" + width);
      if (slug === "workshop") {
        const event = body.locator(".event-row");
        await event.scrollIntoViewIfNeeded();
        assert.equal(await event.locator("h3").innerText(), "종이 콜라주 클래스");
        assert.equal(await event.locator(".event-status").innerText(), "예약 가능 · 2명 남음");
        assert.match(await event.innerText(), /14:00/);
        const day = (await event.locator("strong").innerText()).replaceAll(".", "-");
        assert.equal(new Date(day + "T00:00:00Z").getUTCDay(), 6);
        assert.ok(await event.getByRole("button", { name: "예약 신청" }).isDisabled());
        if ([390, 1440].includes(width)) await capture(p, "story-slot-workshop-" + width);
      }
      if (slug === "interior") {
        const expand = dialog.getByRole("button", { name: "전체 화면", exact: true });
        await click(expand);
        await dialog.locator(".example-devices button[aria-label='전체 화면 종료']").waitFor();
        await click(dialog.getByRole("button", { name: "전체 화면 종료", exact: true }));
      }
      await body.evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "instant" }));
      await p.waitForFunction(() => document.querySelector(".site-example-dialog-body")?.scrollTop > 100);
      if (slug === "portfolio" && width >= 1024) await p.keyboard.press("Escape");
      else await click(close);
      await dialog.waitFor({ state: "detached" });
      await p.waitForFunction((el) => document.activeElement === el, await trigger.elementHandle());
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      assert.ok(Math.abs(top - (await p.evaluate(() => scrollY))) < 2, "restore page position");
      assert.equal(p.url(), startUrl);
    }
    assert.deepEqual([errors, requests, starts], [[], [], []]);
    console.log("PASS stories", width, "static hero, 3 modal sites, scroll, QR, focus, no creation");
  } catch (e) {
    console.error("FAIL ideas", width, stage, String(e).slice(0, 650));
    await capture(p, "failed-ideas-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
  }
}

// Opening a read-only example must not replace a signed-in member's work.
async function checkExisting(size) {
  const ctx = await contextAt(size),
    p = await ctx.newPage(),
    user = identity();
  try {
    await begin(p, { kind: "example", slug: "cafe" }, user);
    const { uid } = await auth.getUserByEmail(user.email);
    await go(p, "menu");
    await field(p, "name", "지켜야 할 내 작업");
    await go(p, "hero");
    const before = await saved(p, uid, "hero");
    assert.equal(before.draft.name, "지켜야 할 내 작업");
    const requests = [];
    p.on("request", (r) => {
      if (r.url().startsWith(base + "/api/site/") && r.method() !== "GET")
        requests.push(new URL(r.url()).pathname);
    });
    await p.goto("/use-cases");
    await p.locator('.modu-account a[href="/dashboard"]').waitFor();
    assert.deepEqual(await p.evaluate(ideaIssues), []);
    const after = (await db.doc("sites/" + uid).get()).data();
    assert.deepEqual(requests, []);
    assert.equal(after.revision, before.revision);
    assert.deepEqual(after.draft, before.draft);
    assert.equal(after.published, null);
    console.log("PASS stories existing draft", size[0], "3 read-only previews, unchanged revision");
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}

try {
  for (const size of sizes) {
    if (options.length && !options.includes(String(size[0]))) continue;
    await check(size);
    if ([390, 1440].includes(size[0])) await checkExisting(size);
  }
} finally {
  await closeQA();
}
