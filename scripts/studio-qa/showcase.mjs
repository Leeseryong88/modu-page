import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { browser, pageFor, engine, errors } from "./session.mjs";
import { widths, waitVisiblePhotos, button } from "./actions.mjs";

const output = ".local/modu-qa/showcase";
await mkdir(output, { recursive: true });
const items = ["chef", "florist", "diver", "director", "cafe", "trainer", "photographer", "interior"];
const checks = [];
const report = [];
const warn = [];
let active;

async function save(p, name, fullPage = false) {
  await waitVisiblePhotos(p);
  await p.waitForTimeout(180);
  await p.screenshot({
    path: output + "/" + (engine === "msedge" ? "" : engine + "-") + name + ".jpg",
    animations: "disabled",
    quality: 88,
    fullPage,
  });
}
async function measure(p, label, width) {
  const result = await p.evaluate(() => {
    const spill = [];
    for (const el of document.querySelectorAll(
      "h1,h2,h3,button,a,select,.fo-block,.fo-frame,.pc-live .pc-copy,.pc-live .pc-tagline,.mx,.mx-detail,.gx-info,.gx-tools",
    )) {
      if (!el.offsetWidth || el.closest(".pc-sample,.sr-only,.fo-strip,.mp-scene")) continue;
      const r = el.getBoundingClientRect();
      // Firefox reports zero clientWidth for inline anchors, even when
      // their line boxes fit. Check those boxes against the viewport.
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 3 && getComputedStyle(el).overflowX !== "auto")
        spill.push([
          el.className,
          el.textContent.trim().slice(0, 26),
          Math.round(el.scrollWidth - el.clientWidth),
        ]);
      if (
        (r.left < -2 || (!el.clientWidth && r.right > innerWidth + 2)) &&
        !el.closest(".profile-cover,.fo-strip")
      )
        spill.push(["outside", el.className, r.left]);
    }
    return {
      extra: document.documentElement.scrollWidth - innerWidth,
      spill: spill.slice(0, 6),
      broken: [...document.images].filter((img) => img.complete && !img.naturalWidth && !!img.currentSrc)
        .length,
    };
  });
  report.push({ label, width, ...result });
  if (result.spill.length) warn.push({ label, width, list: result.spill });
  assert.equal(result.extra, 0, label + " width " + width);
  assert.equal(result.broken, 0, label + " images");
}
async function loadAll(p) {
  await p.locator(".fo-page img").evaluateAll((imgs) =>
    Promise.all(
      imgs.map((img) => {
        img.loading = "eager";
        return img.decode();
      }),
    ),
  );
  await p.evaluate(() => document.fonts.ready);
}
try {
  const compact = process.argv.includes("compact");
  for (const width of compact ? [390, 1440] : widths) {
    const p = (active = await pageFor(
      width,
      width === 320 ? 700 : width === 390 ? 844 : width < 600 ? 880 : width === 768 ? 1024 : 930,
    ));
    p.setDefaultTimeout(15000);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.goto("/");
    await p.waitForLoadState("networkidle");
    await save(p, "home-" + width);
    await measure(p, "home", width);
    if (width === 390) {
      for (let i = 0; i < 8; i++) {
        await p.locator(".mp-designs button").nth(i).click();
        await p.locator(".mx").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await save(p, "home-sample-" + i);
        await measure(p, "mobile-choice-" + i, width);
        const card = p.locator(".mx");
        const old = await card.locator(".mx-picker").innerText();
        await card
          .locator(".mx-change,.mx-date:nth-of-type(2),.mx-pills button:nth-child(2)")
          .first()
          .click();
        assert.notEqual(await card.locator(".mx-picker").innerText(), old);
      }
      checks.push("8 mobile interactions");
    }
    await p.goto("/examples");
    await p.waitForLoadState("networkidle");
    assert.equal(await p.locator(".gx-grid article").count(), 8);
    await save(p, "gallery-" + width);
    await measure(p, "gallery", width);
    if (width === 390) {
      const flower = p.locator('[data-example="florist"]');
      await button(p, "예약·주문").click();
      assert.equal(await p.locator(".gx-grid article").count(), 3);
      await p.getByLabel("분위기", { exact: true }).selectOption({ label: "따뜻한" });
      assert.equal(await p.locator(".gx-grid article").count(), 2);
      await p.getByLabel("업종", { exact: true }).selectOption("florist");
      assert.equal(await p.locator(".gx-grid article").count(), 1);
      await flower.locator(".gx-save").click();
      await p.reload();
      await p.waitForLoadState("networkidle");
      await p.locator(".gx-tools button").click();
      assert.equal(await p.locator(".gx-grid article").count(), 1);
      assert.equal(await flower.locator(".gx-save").getAttribute("aria-pressed"), "true");
      await flower.locator(".gx-save").click();
      await p.locator(".gx-empty").waitFor();
      await p.locator(".gx-empty button").click();
      checks.push("3 filters, bookmark across reload, empty state and reset");
      await flower.locator(".gx-cover").click();
      const dialog = p.locator(".site-example-dialog");
      await dialog.waitFor();
      for (const i of [0, 1, 2, 3]) {
        await dialog.locator(".example-devices button").nth(i).click();
        await save(p, "device-" + i);
        const w = await dialog.locator(".folio").evaluate((e) => e.offsetWidth);
        if (i < 3) assert.equal(w, [1280, 768, 390][i]);
        else assert.equal(await dialog.getAttribute("data-full"), "true");
      }
      await dialog.locator('[data-guide="industry"]').click();
      const guide = p.locator(".creation-guide");
      await guide.getByLabel("직업 또는 업종 검색").fill("꽃집");
      await guide.locator('[data-template="꽃집"]').click();
      await guide.locator("input[name=name]").fill("오후의 정원");
      assert.equal(await guide.locator(".cg-stage .pc-bloom").count(), 1);
      let uploads = 0;
      p.on("request", (r) => {
        if (r.method() === "POST" && r.url().includes("/api/media")) uploads++;
      });
      await guide.locator(".cg-continue").click();
      await guide.locator("input[type=file]").setInputFiles("public/images/examples/cafe.webp");
      await guide.locator(".cg-pictures img").first().waitFor();
      await guide.locator("[data-expand]").click();
      const expanded=dialog.filter({has:p.locator(".cg-close-preview")});
      await expanded.locator(".pc-live.pc-bloom").waitFor();
      assert.equal(uploads, 0);
      await expanded.locator(".cg-close-preview").click();
      assert.equal(await guide.locator(".cg-pictures img").count(), 1);
      await guide.locator(".dialog-close").click();
      await guide.waitFor({ state: "detached" });
      await dialog.locator(".dialog-close").click();
      await dialog.waitFor({state:"detached"});
      checks.push("phone, tablet, desktop, full, own photo preview without upload");
    }
    for (const slug of items) {
      const trigger = p.locator('[data-example="' + slug + '"] .gx-cover');
      await trigger.click();
      const dialog = p.locator(".site-example-dialog");
      await dialog.locator(".folio").waitFor();
      assert.equal(await dialog.locator(".folio").getAttribute("data-experience"), slug);
      await loadAll(p);
      await measure(p, slug, width);
      if (width === 390 || width === 1440) await save(p, "viewer-" + slug + "-" + width);
      const message = dialog.locator(".inquiry-form textarea").last();
      if (width === 390 || width === 1440) {
        let action = dialog.locator(".fo-request").first();
        if (slug === "chef" || slug === "florist") {
          await dialog.locator(".fo-choices button").nth(1).click();
          action = dialog.locator(".fo-pick-copy .fo-request");
        }
        if (slug === "diver") {
          action = dialog.locator(".event-row a").first();
          assert.equal(await dialog.locator(".event-row a").count(), 1);
        }
        if (["interior", "director", "photographer"].includes(slug)) {
          await dialog.locator(".fo-frame").first().click();
          const lightbox = p.locator(".lightbox");
          await lightbox.waitFor();
          if (slug === "interior") {
            const pair = lightbox.locator(".fo-split-photo");
            assert(await pair.evaluate((el) => Math.abs(el.clientWidth - el.parentElement.clientWidth) < 2));
            assert.equal(await pair.locator("img").count(), 2);
            const range = lightbox.locator(".fo-split-photo input");
            await range.press("ArrowRight");
            assert.equal(await range.inputValue(), "51");
            await button(lightbox, "변경 전").click();
            assert.equal(await range.inputValue(), "100");
            await button(lightbox, "비교").click();
          }
          await save(p, "detail-" + slug + "-" + width);
          action = lightbox.locator(".fo-request");
        } else {
          const section =
            slug === "chef" || slug === "florist"
              ? ".fo-selection"
              : slug === "diver"
                ? ".schedule-block"
                : ".fo-services";
          await dialog
            .locator(section)
            .first()
            .evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
          await save(p, "choice-" + slug + "-" + width);
        }
        const selected = await action.getAttribute("aria-label");
        await action.click();
        await p.waitForTimeout(180);
        const value = await message.inputValue();
        assert(
          value.includes(selected ? selected.split(" · ")[0] : "제주 바다 입문반"),
          slug + " prefill " + value,
        );
        assert((await dialog.locator(".inquiry-form select").first().inputValue()) !== "일반 문의");
        if (slug === "florist") {
          await message.fill(value + "기념일을 위한 따뜻한 꽃을 원해요.");
          await dialog.locator(".fo-choices button").first().click();
          await dialog.locator(".fo-pick-copy .fo-request").click();
          const changed = await message.inputValue();
          assert(
            changed.includes("기념일을 위한") && changed.includes("꽃다발") && !changed.includes("꽃바구니"),
          );
          await save(p, "inquiry-" + width);
        }
      }
      await dialog.locator(".dialog-close").click();
      await dialog.waitFor({ state: "detached" });
    }
    await p.close();
    console.log("showcase", engine, width);
  }
  checks.push("8 interactive examples and inquiry contexts on phone and desktop");
  const original = ["portfolio", "professional", "workshop", "lawyer", "bookclub", "moving"];
  // Isolate the two devices. Navigating in the same tick as a resize
  // cancels the additional font subsets requested by the old document.
  for (const w of [390, 1440]) {
    const p = (active = await pageFor(w, w === 390 ? 844 : 900));
    for (const slug of [...items, ...original]) {
      const response = await p.goto("/examples/" + slug);
      assert.equal(response.status(), 200);
      await p.locator(".fo-page").waitFor();
      await loadAll(p);
      assert.equal(
        await p.evaluate(() => Array.from(document.fonts).filter((face) => face.status === "error").length),
        0,
      );
      if (items.includes(slug)) {
        await save(p, "site-" + slug + "-" + w);
        if (!compact) await save(p, "page-" + slug + "-" + w, true);
      } else await p.waitForLoadState("networkidle");
      await measure(p, "direct-" + slug, w);
    }
    await p.close();
  }
  const p = (active = await pageFor(390, 844));
  await p.goto("/examples/chef");
  await loadAll(p);
  for (const w of [1440, 390]) {
    await p.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
    await p.evaluate(() => document.querySelector(".fo-page").getBoundingClientRect());
    await p.evaluate(() => document.fonts.ready);
    await p.waitForLoadState("networkidle");
    assert.equal(
      await p.evaluate(() => Array.from(document.fonts).filter((face) => face.status === "error").length),
      0,
    );
    await measure(p, "resize-chef", w);
  }
  checks.push("14 direct routes at both widths and an in-place resize round trip");
  assert.deepEqual(errors, []);
} catch (e) {
  if (active && !active.isClosed()) await save(active, "failure-" + engine).catch(() => {});
  throw e;
} finally {
  await writeFile(
    output + "/showcase-" + engine + ".json",
    JSON.stringify({ engine, checks, report, warn, errors }, null, 2),
  );
  console.log(checks, "Warnings", warn.length, JSON.stringify(warn.slice(0, 4)));
  await browser.close();
}
