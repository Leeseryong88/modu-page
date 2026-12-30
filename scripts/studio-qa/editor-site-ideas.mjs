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
import { accessibilityIssues } from "./editor-axe.mjs";

const options = process.argv.slice(2);
const slugs = catalog.galleryExamples.map((item) => item.slug);
const highlighted = ["interior", "workshop", "portfolio"];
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
    await p.locator("#usage-guide").waitFor();
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await link.getAttribute("aria-current"), "page");
    await assertLayout(p, "ideas header");
    const shot = [320, 390, 1440].includes(width);
    const audit = [320, 1440].includes(width);
    const panel = p.locator("#usage-guide");
    const tabs = p.getByRole("tab");
    const dialog = p.getByRole("dialog");
    assert.equal(await tabs.count(), 3);
    const validate = async (scope, slug) => {
      assert.equal(await scope.getByRole("listitem").count(), 3);
      const preview = scope.getByRole("link", { name: "예시 보기", exact: true });
      assert.equal(await preview.getAttribute("href"), "/examples/" + slug);
      const start = scope.locator("[data-guide=example]");
      const url = decodeURIComponent(await start.getAttribute("href"));
      assert.ok(url.includes("/dashboard/editor?example=" + slug + "&guided=1&start=example"), slug);
      await assertLayout(p, slug);
      const clipped = await scope.evaluate((node) =>
        [...node.querySelectorAll("a,button,ol,li,[role=region]")].flatMap((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 &&
            (box.left < -1 || box.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2)
            ? [el.tagName]
            : [];
        }),
      );
      assert.deepEqual(clipped, [], slug + " clipped");
    };
    await ctx.grantPermissions(["clipboard-write"], { origin: base });
    for (const [i, slug] of highlighted.entries()) {
      stage = "featured " + slug;
      if (i) await click(tabs.nth(i));
      await panel.locator('[data-case="' + slug + '"]').waitFor();
      await panel.locator("img").evaluateAll((images) => Promise.all(images.map((el) => el.decode())));
      assert.equal(await tabs.nth(i).getAttribute("aria-selected"), "true");
      await validate(panel, slug);
      if (shot) await capture(p, "ideas-" + slug + "-" + width);
      if (i === 0) {
        const card = panel.locator("[data-case] a");
        assert.equal(await card.getAttribute("href"), "/examples/interior");
        await decode(card);
      }
      if (audit) assert.deepEqual(await accessibilityIssues(p), []);
      await click(panel.locator("summary"));
      await click(panel.getByRole("button", { name: "문구 복사" }));
      await panel.getByText("복사했어요").waitFor();
      await click(panel.locator("summary"));
    }
    if (width >= 1024) {
      await tabs.last().focus();
      for (const [key, id] of [
        ["ArrowRight", 0],
        ["ArrowLeft", 2],
        ["Home", 0],
        ["End", 2],
      ]) {
        await p.keyboard.press(key);
        await p.waitForFunction(
          (i) =>
            document.querySelectorAll("[role=tab]")[i] === document.activeElement &&
            document.activeElement.getAttribute("aria-selected") === "true",
          id,
        );
      }
    }
    stage = "ideas";
    const section = p.locator('section[aria-labelledby="more-uses"]');
    const filters = section.getByRole("group").locator("button");
    const cards = section.locator("[data-idea]");
    assert.equal(await filters.count(), 5);
    assert.equal(
      await filters.evaluateAll((nodes) => new Set(nodes.map((n) => n.offsetTop)).size),
      1,
      "one row of filters",
    );
    const all = async () => cards.evaluateAll((nodes) => nodes.map((n) => n.dataset.idea));
    const initial = await all();
    assert.deepEqual([...highlighted, ...initial].sort(), [...slugs].sort());
    const byGroup = [];
    for (let i = 1; i < (await filters.count()); i++) {
      await click(filters.nth(i));
      await section
        .locator("[aria-pressed=true]")
        .filter({ hasText: await filters.nth(i).innerText() })
        .waitFor();
      const members = await all();
      assert.ok(members.length > 0);
      byGroup.push(...members);
      await assertLayout(p, "filter " + i);
    }
    assert.deepEqual(byGroup.sort(), [...initial].sort());
    await click(filters.first());
    await section.locator("h2").evaluate((el) => el.scrollIntoView({ behavior: "instant", block: "start" }));
    await cards.locator("img").evaluateAll((images) =>
      Promise.all(
        images.map((el) => {
          el.loading = "eager";
          return el.decode();
        }),
      ),
    );
    if (shot) await capture(p, "ideas-gallery-" + width);
    for (const slug of initial) {
      stage = "dialog " + slug;
      const trigger = section.locator('[data-idea="' + slug + '"]');
      await click(trigger);
      await dialog.waitFor();
      await validate(dialog, slug);
      for (const target of [dialog.locator(".dialog-close"), dialog.locator("a[data-guide]")]) {
        const rect = await target.boundingBox();
        assert.ok(rect.y >= -1 && rect.y + rect.height <= size[1] + 1, "always visible " + slug);
      }
      if (slug === "florist") {
        if (shot) await capture(p, "ideas-message-" + width);
        if (audit) assert.deepEqual(await accessibilityIssues(p), []);
        await click(dialog.getByRole("button", { name: "문구 복사" }));
        await dialog.getByText("복사했어요").waitFor();
      }
      if (width >= 1024) await p.keyboard.press("Escape");
      else await click(dialog.locator(".dialog-close"));
      await dialog.waitFor({ state: "detached" });
      if (width >= 1024)
        await p.waitForFunction((slug) => document.activeElement?.dataset.idea === slug, slug);
    }
    stage = "copy fallback and open the QR example";
    await click(tabs.first());
    if (audit) {
      await p.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }),
      );
      await click(panel.locator("summary"));
      await click(panel.getByRole("button", { name: "문구 복사" }));
      await panel.getByText("위 문구를 직접 선택해 복사해 주세요.").waitFor();
      assert.match(await p.evaluate(() => getSelection()?.toString() ?? ""), /QR 코드/);
    }
    await click(panel.locator("[data-case] a"));
    await p.waitForURL("**/examples/interior");
    await p.locator(".business-site").waitFor();
    assert.deepEqual([errors, requests, starts], [[], [], []]);
    console.log(
      "PASS ideas",
      width,
      "QR, 3 features, 11 guides, 4 groups, copy, links, no draft",
      audit ? "and accessibility" : "",
    );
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
    const i = highlighted.indexOf(slug);
    if (i >= 0) await click(p.getByRole("tab").nth(i));
    else await click(p.locator('[data-idea="' + slug + '"]'));
    const scope = i >= 0 ? p.locator("#usage-guide") : p.getByRole("dialog");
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
      await click(p.getByRole("tab", { name: "공방 예약" }));
      await click(p.locator("#usage-guide a[data-guide=example]"));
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
  for (const [i, slug] of slugs.entries())
    if (
      (!options.length && highlighted.includes(slug)) ||
      options.includes("all-starts") ||
      options.includes(slug)
    )
      await enter(slug, sizes[i % sizes.length]);
} finally {
  await closeQA();
}
