import assert from "node:assert/strict";
import sharp from "sharp";
import { browser, pageFor, screen, base } from "./session.mjs";
import { record, overlook, pageReady, waitVisiblePhotos } from "./actions.mjs";
const before = process.argv.includes("before");
const phase = before ? "before" : "after";
const rows = [];
const site = "modu-benchmark";
try {
  if (!before) {
    const icon = await fetch(base + "/favicon.ico", { redirect: "error" });
    assert.equal(icon.status, 200);
    const body = Buffer.from(await icon.arrayBuffer());
    assert.equal(body.readUInt16LE(2), 1);
    assert.equal(body.readUInt16LE(4), 3);
    assert.deepEqual([body[6], body[22], body[38]], [16, 32, 48]);
  }
  for (const width of [1440, 390]) {
    const mobile = width === 390;
    const p = await pageFor(width, mobile ? 844 : 900);
    const suffix = mobile ? "-mobile" : "";
    await p.goto("/");
    await p.locator(".mp-intro").waitFor();
    await waitVisiblePhotos(p);
    await screen(p, phase + "-home" + suffix);
    const landing = await overlook(p);
    await p.addInitScript(() => {
      const events = (window.measuredEvents = []);
      if (!PerformanceObserver.supportedEntryTypes.includes("event")) return;
      const observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (e.interactionId) events.push({ id: e.interactionId, type: e.name, duration: e.duration });
      });
      observer.observe({ type: "event", durationThreshold: 16, buffered: true });
    });
    const scripts = new Set(),
      photos = new Map(),
      bad = [],
      requests = [];
    p.on("response", (r) => {
      const url = new URL(r.url());
      if (url.origin !== base && url.protocol.startsWith("http")) bad.push(url.origin);
      if (url.origin === base) {
        if (r.request().resourceType() === "script") scripts.add(url.pathname);
        if (r.request().resourceType() === "image") photos.set(r.url(), r);
        requests.push(url.pathname);
        if (r.status() >= 400 && ["image", "stylesheet", "script"].includes(r.request().resourceType()))
          bad.push(r.status() + " " + url.pathname);
      }
    });
    const response = await p.goto("/" + site);
    assert.equal(response.status(), 200);
    await pageReady(p);
    await p.waitForLoadState("networkidle");
    const page = await overlook(p);
    const headline = await p.locator("h1").textContent();
    assert.equal(headline, "온유 키친");
    const { src, frameHeight } = await p
      .locator(".pc-image")
      .first()
      .evaluate((i) => ({
        src: i.currentSrc,
        frameHeight: Math.round(i.getBoundingClientRect().height),
      }));
    const cover = new URL(src).pathname;
    const coverRequests = requests.filter((x) => x === cover).length;
    const coverInfo = {};
    if (!before) {
      const file = await photos.get(src).body();
      const { width, height } = await sharp(file).metadata();
      Object.assign(coverInfo, { width, height, bytes: file.length, frameHeight });
      assert(height >= frameHeight, "Do not stretch the landscape cover vertically on a 1x display");
    }
    const originalFont = await p.evaluate(() =>
      [...document.fonts].some((f) => f.family.includes("Noto Sans KR") && f.status === "loaded"),
    );
    if (!before) {
      assert.equal(coverRequests, 1);
      assert.equal(await p.locator("script#__NEXT_DATA__").count(), 0);
      assert.equal(await p.locator('script#modu-visitor[type="module"][defer]').count(), 1);
      assert(scripts.size > 0 && [...scripts].every((path) => path.startsWith("/modu-visitor/")));
      assert.match(response.headers()["cache-control"], /no-store/);
      const noJs = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width, height: mobile ? 844 : 900 },
        locale: "ko-KR",
      });
      try {
        const first = await noJs.newPage();
        const rendered = await first.goto(base + "/" + site);
        assert.equal(rendered.status(), 200);
        assert.equal(await first.locator("h1").textContent(), headline);
        assert(
          await first
            .locator(".pc-image")
            .first()
            .evaluate((img) => img.complete && img.naturalWidth > 0),
        );
        assert((await first.locator('[data-part="projects"]').count()) > 0);
        assert((await first.locator('link[rel="canonical"]').count()) === 1);
      } finally {
        await noJs.close();
      }
      assert(originalFont, "Original Korean typeface must be available");
      assert((await response.text()).includes("온유 키친"));
      await screen(p, "after-public" + suffix);
      assert.equal(await p.locator("head link[rel=preload][as=image]").count(), 1);
      assert.equal(await p.locator(".studio,.editor-sidebar,.assembly-header,.dashboard").count(), 0);
    }
    const initial = [...scripts];
    const initialReqs = [...requests];
    const code = await Promise.all(
      initial.map(async (src) => {
        const res = await fetch(base + src, { redirect: "error" });
        if (!before) {
          assert.equal(res.status, 200);
          assert.match(res.headers.get("cache-control"), /max-age=31536000/);
          assert.match(res.headers.get("cache-control"), /immutable/);
        }
        return res.text();
      }),
    );
    const identifiers = [
      "firebase-auth",
      "/api/site/publish",
      "/api/media/upload",
      "/api/session",
      "/api/site/start",
      "글과 사진을 눌러 수정",
      "저장하지 못한 초안이 있어요",
      "FIREBASE_PRIVATE_KEY",
      "google-auth-button",
    ];
    const excluded = identifiers.filter((key) => code.some((script) => script.includes(key)));
    const stylingUtility = code.some((s) =>
      ["mix-blend", "mask-conic", "space-x-reverse", "scroll-mt"].every((key) => s.includes(key)),
    );
    if (!before) {
      assert.equal(stylingUtility, false, "Visitor loaded the management button class merger");
      assert.deepEqual(excluded, []);
      assert.deepEqual(
        initialReqs.filter((path) => path.startsWith("/api/") && !path.startsWith("/api/media/")),
        [],
      );
    }
    const toggle = p.locator(".fo-toggle");
    if (await toggle.isVisible()) await toggle.click();
    await p.locator('.fo-header nav a[href="#projects"]').click();
    await p.waitForTimeout(800);
    await p.locator(".fo-frame").first().click();
    await p.locator(".lightbox img").evaluate((i) => i.decode());
    await p.keyboard.press("ArrowRight");
    await p.waitForTimeout(150);
    await p.keyboard.press("Escape");
    await p.locator(".lightbox").waitFor({ state: "detached" });
    await p.waitForTimeout(450);
    const eventSample = await p.evaluate(() => {
      const events = window.measuredEvents;
      const byInteraction = new Map();
      for (const entry of events)
        byInteraction.set(entry.id, Math.max(byInteraction.get(entry.id) || 0, entry.duration));
      const timings = [...byInteraction.values()];
      return {
        thresholdMs: 16,
        observed: timings.length,
        maxDurationMs: timings.length ? Math.max(...timings) : null,
        timings,
      };
    });
    rows.push({
      width,
      landing,
      page,
      headline,
      coverRequests,
      originalFont,
      initialScripts: initial.length,
      ...(!before && { serverHTMLWithoutJS: true, immutableScripts: true, coverInfo }),
      matchedOwnerCode: excluded,
      stylingUtility,
      brokenResources: bad,
      eventSample,
    });
    if (!before) assert.deepEqual(bad, []);
    await p.context().close();
  }
  await record(
    phase + "-visitor",
    {
      note: "메뉴 이동·사진 열기·다음 사진·닫기 중 Event Timing이 보고한 16ms 이상 상호작용. 실제 사용자 INP와 구분.",
      ...(!before && { fallbackIconSizes: [16, 32, 48] }),
      rows,
    },
    !before,
  );
} finally {
  await browser.close();
}
