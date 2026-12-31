import { browser, engine, errors, pageFor } from "./session.mjs";
import { button } from "./actions.mjs";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

// Public demo pages only. No credentials, form submissions or real accounts.
const widths = process.argv.includes("quick") ? [390] : [320, 360, 361, 375, 390, 430, 600, 760];
const output = ".local/modu-qa/showcase";
const rows = [],
  jumps = [],
  arrows = [],
  covers = [],
  blocked = new Set();
const live = ".mx-stack > :not([aria-hidden])";
const ordered = ["chef", "diver", "director", "trainer", "cafe", "florist", "photographer", "interior"];
let active;
let stage = "";

async function returnToItem(page, trigger) {
  await page.keyboard.press("Escape");
  await page.locator(".site-example-dialog").waitFor({ state: "detached" });
  await page.waitForFunction((node) => document.activeElement === node, await trigger.elementHandle());
}

async function verifyTarget(page, card, slug, pick, width) {
  const opener = card.locator(slug === "diver" ? ".mx-line button" : ".mx-thumb");
  const title =
    slug === "diver"
      ? await card.locator(".mx-date[aria-pressed=true] span").evaluate((el) => el.firstChild.textContent)
      : (await opener.getAttribute("aria-label")).split(" · 자세히")[0];
  await opener.tap();
  const dialog = page.locator(".site-example-dialog");
  await dialog.waitFor();
  await page.waitForFunction(() => document.activeElement?.closest(".site-example-dialog-body"));
  const focus = dialog.locator(".site-example-dialog-body :focus");
  const target = await focus.evaluate((element) => {
    const body = element.closest(".site-example-dialog-body");
    const r = element.getBoundingClientRect();
    const box = body.getBoundingClientRect();
    const bar = body.querySelector(".fo-header").getBoundingClientRect();
    const center = r.top + r.height / 2;
    return {
      visible:
        center >= Math.max(box.top, bar.bottom) - 2 &&
        center <= box.bottom + 2 &&
        r.right > box.left &&
        r.left < box.right,
      section: element.closest("[data-part]")?.dataset.part,
      text: element.getAttribute("aria-label") || element.innerText,
      selected: element.getAttribute("aria-pressed"),
    };
  });
  assert(target.text.includes(title), JSON.stringify({ title, target }));
  assert.equal(target.visible, true, JSON.stringify({ title, target }));
  if (slug === "chef" || slug === "florist") assert.equal(target.selected, "true");
  const section =
    slug === "diver" ? "schedule" : slug === "cafe" || slug === "trainer" ? "services" : "projects";
  assert.equal(target.section, section);
  let inquiry = false;
  if (pick === 1 && slug !== "diver") {
    let action;
    if (target.selected !== null) {
      assert.equal(await dialog.locator(".fo-pick-copy h3").textContent(), title);
      action = dialog.locator(".fo-pick-copy .fo-request");
    } else if (section === "services") {
      action = focus.locator(".fo-request");
    } else {
      await focus.click();
      await page.locator(".lightbox").waitFor();
      assert.equal(await page.locator(".lightbox h2").textContent(), title);
      action = page.locator(".lightbox .fo-request");
    }
    await action.click();
    await page.locator(".lightbox").waitFor({ state: "detached" });
    assert((await dialog.locator(".inquiry-form textarea").inputValue()).includes(title));
    inquiry = true;
  }
  await returnToItem(page, opener);
  jumps.push({ width, slug, pick, section, focusReturned: true, visible: true, inquiry });
}

try {
  await mkdir(output, { recursive: true });
  for (const width of widths) {
    const page = (active = await pageFor(width, width <= 360 ? 690 : 844, { hasTouch: true }));
    await page.emulateMedia({ reducedMotion: "reduce" });
    // The WebKit Firebase client may try to initialize the Google popup library.
    // This local test deliberately stays offline outside the app.
    await page.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (req.method() === "GET" && (url.hostname === "127.0.0.1" || url.protocol === "data:"))
        return route.continue();
      if (req.method() !== "GET") errors.push("unexpected " + req.method());
      blocked.add(url.hostname);
      return route.abort();
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const card = page.locator(".mx");
    for (const [index, slug] of ordered.entries()) {
      stage = width + " " + slug;
      await page.locator(".mp-designs button").nth(index).click();
      await card.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      assert.equal(await card.getAttribute("data-site"), slug);
      const options = card.locator(".mx-picker button[aria-pressed]");
      const count = slug === "chef" ? 6 : await options.count();
      assert(count >= 2);
      const positions = [];
      for (let pick = 0; pick < count; pick++) {
        stage = width + " " + slug + " " + pick;
        if (pick) await (slug === "chef" ? card.locator(".mx-change") : options.nth(pick)).tap();
        await card.evaluate((el) =>
          Promise.all(Array.from(el.querySelectorAll("img"), (img) => img.decode())),
        );
        if (pick || slug !== "chef") {
          if (slug === "chef")
            assert.match(await card.locator(".mx-change").innerText(), new RegExp(pick + " / 5"));
          else assert.equal(await options.nth(pick).getAttribute("aria-pressed"), "true");
        }
        assert.equal(await card.locator(live).count(), 1);
        assert.equal(await card.locator(".mx-stack > :visible").count(), 1);
        const position = await card.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const y = (selector) =>
            Math.round(el.querySelector(selector).getBoundingClientRect().top - box.top);
          const full = el.querySelector(".mx-full").getBoundingClientRect();
          const heading = el.querySelector(".mx-heading").getBoundingClientRect();
          return {
            height: el.offsetHeight,
            choose: y(".mx-pills,.mx-change,.mx-date"),
            start: y('.mp-caption [data-guide="example"]'),
            overlap:
              heading.right > full.left &&
              heading.top < full.bottom &&
              heading.bottom > full.top &&
              heading.left < full.right,
            excess: Math.max(
              0,
              document.documentElement.scrollWidth - innerWidth,
              ...[...el.querySelectorAll("button,.mx-description")].map((e) => e.scrollWidth - e.clientWidth),
            ),
          };
        });
        assert(!position.overlap, stage);
        assert(position.excess <= 2, stage + " overflow " + position.excess);
        positions.push(position);
        if (width === 390 || (width === 320 && pick === 1)) await verifyTarget(page, card, slug, pick, width);
      }
      const drift = (key) =>
        Math.max(...positions.map((p) => p[key])) - Math.min(...positions.map((p) => p[key]));
      const shifts = [drift("choose"), drift("try"), drift("height")];
      assert(Math.max(...shifts) <= 1, stage + " movement " + shifts);
      rows.push({ width, slug, count, shifts });
      if (width === 390) {
        if (slug !== "chef") {
          await options.last().focus();
          await page.keyboard.press("ArrowRight");
          assert.equal(await card.getAttribute("data-site"), slug);
          assert.equal(await options.first().getAttribute("aria-pressed"), "true");
          await page.keyboard.press("ArrowLeft");
          assert.equal(await options.last().getAttribute("aria-pressed"), "true");
          arrows.push(slug);
        }
        const cover = button(card, await card.locator(".mx-hero").getAttribute("aria-label"));
        await cover.tap();
        const body = page.locator(".site-example-dialog-body");
        await body.waitFor();
        assert.equal(await body.evaluate((el) => el.scrollTop), 0);
        await returnToItem(page, cover);
        covers.push(slug);
      }
    }
    console.log(
      engine,
      width,
      "items",
      rows.filter((row) => row.width === width).reduce((n, row) => n + row.count, 0),
      "jumps",
      jumps.length,
    );
    await page.context().close();
  }
  assert.deepEqual(errors, []);
  assert.equal(jumps.filter((j) => j.width === 390).length, 25);
  assert.equal(jumps.filter((j) => j.width === 390 && j.inquiry).length, 7);
  const result = { engine, widths, rows, jumps, arrows, covers, errors, externalHostsBlocked: [...blocked] };
  await writeFile(output + "/mobile-items-" + engine + ".json", JSON.stringify(result, null, 2) + "\n");
} catch (e) {
  console.error("Failure at", stage);
  if (active && !active.isClosed()) await active.screenshot({ path: output + "/_items-" + engine + ".jpg" });
  throw e;
} finally {
  await browser.close();
}
