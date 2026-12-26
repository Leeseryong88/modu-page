// Capture exactly the same page route, viewport and subject on both local builds.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { browser, engine, errors, pageFor } from "./session.mjs";

const oldPort = process.argv[2] || "3483";
const port = process.env.PORT || "3482";
assert([port, oldPort].every((v) => /^\d{4,5}$/.test(v)) && port !== oldPort);
assert.equal(engine, "msedge");
const out = ".local/modu-qa/showcase";
await mkdir(out, { recursive: true });
const observations = [];
try {
  for (const width of [390, 1440]) {
    for (const [stage, n] of [
      ["old", oldPort],
      ["new", port],
    ]) {
      const page = await pageFor(width, width === 390 ? 844 : 930);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const visit = async (path) => {
        const response = await page.goto("http://127.0.0.1:" + n + path);
        assert.equal(response.status(), 200);
        await page.waitForLoadState("networkidle");
      };
      const capture = async (name) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(280);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        await page.screenshot({
          path: out + "/" + name + "-" + width + ".jpg",
          animations: "disabled",
          quality: 90,
        });
      };
      if (stage === "old") {
        await visit("/");
        await capture("old-home");
        await visit("/examples");
        await capture("old-gallery");
      }
      for (const slug of ["chef", "florist", "interior"]) {
        await visit("/examples/" + slug);
        const gallery = page.locator(".fo-section-projects").first();
        await gallery.waitFor();
        await gallery.locator("img").evaluateAll((imgs) =>
          Promise.all(
            imgs.map((el) => {
              el.loading = "eager";
              return el.decode();
            }),
          ),
        );
        const focus = stage === "new" && slug !== "interior";
        const subject = gallery.locator(focus ? ".fo-selection" : ".fo-works").first();
        await subject.waitFor();
        if (slug === "interior") {
          await gallery.locator(".fo-frame").first().click();
          const box = page.locator(".lightbox");
          await box.waitFor();
          await box.locator("img").evaluateAll((imgs) => Promise.all(imgs.map((el) => el.decode())));
          assert.equal(await box.locator(".fo-split-photo").count(), stage === "new" ? 1 : 0);
        } else {
          if (focus) {
            const choice = gallery.locator(".fo-choices button").nth(1);
            await choice.click();
            assert.equal(await choice.getAttribute("aria-pressed"), "true");
            await subject
              .locator("img")
              .first()
              .evaluate((el) => el.decode());
          }
          const heading = gallery.locator(".fo-title").first();
          await heading.evaluate((el) => {
            const y = el.getBoundingClientRect().top + scrollY;
            const menu = document.querySelector(".fo-header");
            const occupied = menu.offsetHeight + (parseFloat(getComputedStyle(menu).top) || 0);
            window.scrollTo({ top: y - occupied - 20, behavior: "instant" });
          });
          assert(
            await heading.evaluate(
              (el) => el.getBoundingClientRect().top >= document.querySelector(".fo-header").getBoundingClientRect().bottom,
            ),
          );
        }
        if (width > 600) await page.mouse.move(3, 4);
        const title = await gallery.locator("h2").first().textContent();
        const info = {
          width,
          stage,
          slug,
          title,
          choices: await gallery.locator(".fo-choices button").count(),
        };
        observations.push(info);
        await capture(stage + "-case-" + slug);
        console.log(stage, width, slug, title);
      }
      await page.close();
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(out + "/example-pairs.json", JSON.stringify({ observations, errors }, null, 2) + "\n");
} finally {
  await browser.close();
}
