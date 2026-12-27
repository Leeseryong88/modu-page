import { browser, pageFor, screen, out, errors, scratch } from "./session.mjs";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { button, start, publish, pageReady, overlook, chooseDesign, widths, checkNav } from "./actions.mjs";
const id = "looks-" + Date.now().toString(36);
const editor = await pageFor();
const themes = ["cinema", "ocean", "studio", "motion", "press", "bloom", "archive", "noir"];
const all = [],
  warnings = [];
const strip = (c) =>
  Object.fromEntries(Object.entries(c).filter(([k]) => !["color", "layout", "gallery"].includes(k)));
const getShape = async (p) =>
  p.evaluate(() => {
    const frame = document.querySelector(".fo-page").getBoundingClientRect();
    const result = {};
    for (const selector of [
      ".fo-header",
      ".pc-name",
      ".pc-tagline",
      ".pc-visual",
      ".fo-story",
      ".fo-services",
      ".fo-works",
      ".fo-reach",
    ]) {
      const el = document.querySelector(".fo-page " + selector);
      if (!el) continue;
      const box = el.getBoundingClientRect();
      result[selector] = [box.x - frame.x, box.y - frame.y, box.width, box.height].map((n) => Math.round(n));
    }
    return result;
  });
const heights = (w) => (w < 600 ? 844 : w === 768 ? 1024 : w === 1024 ? 768 : w === 1920 ? 1080 : 900);
const appearance = async (p) =>
  p.evaluate(async () => {
    const result = {};
    const page = document.querySelector(".fo-page");
    // A switch between looks interpolates button colors for 200ms. Sample
    // the final colors on both pages, including before the first publish.
    const frame = page.querySelector(".fo-frame");
    if (frame) {
      frame.getBoundingClientRect();
      const transitions = frame
        .getAnimations()
        .filter((a) => a instanceof CSSTransition && a.playState === "running");
      await Promise.allSettled(transitions.map((a) => a.finished));
    }
    for (const selector of [
      ".fo-header",
      ".pc-name",
      ".pc-tagline",
      ".pc-visual",
      ".pc-image",
      ".fo-bio",
      ".fo-frame",
      ".fo-reach h2",
    ]) {
      const element = page.querySelector(selector);
      if (!element) continue;
      const style = getComputedStyle(element);
      result[selector] = Object.fromEntries(
        [
          "fontFamily",
          "fontSize",
          "lineHeight",
          "fontStyle",
          "fontWeight",
          "letterSpacing",
          "textAlign",
          "color",
          "backgroundColor",
          "borderRadius",
          "objectFit",
          "objectPosition",
        ].map((field) => [field, style[field]]),
      );
      if (element instanceof HTMLImageElement) result[selector].source = new URL(element.currentSrc).pathname;
      if ([".pc-name", ".pc-tagline", ".fo-bio"].includes(selector)) result[selector].text = element.textContent;
    }
    return result;
  });
// Match the actual canvas height. The editor's toolbar is outside the site.
async function comparePreview(p, theme, editorSize, preview, previewStyle) {
  const publicShape = await getShape(p);
  const publicStyle = await appearance(p);
  const styleDifferences = [];
  for (const key of new Set([...Object.keys(previewStyle), ...Object.keys(publicStyle)])) {
    for (const field of Object.keys(previewStyle[key] ?? publicStyle[key])) {
      const left = previewStyle[key]?.[field],
        right = publicStyle[key]?.[field];
      if (left !== right) styleDifferences.push({ key, field, left, right });
    }
  }
  const differences = [...new Set([...Object.keys(preview), ...Object.keys(publicShape)])].map((key) => {
    if (!preview[key] || !publicShape[key]) return { key, offset: Infinity };
    return { key, offset: Math.max(...preview[key].map((n, i) => Math.abs(n - publicShape[key][i]))) };
  });
  const maxOffset = Math.max(...differences.map((d) => d.offset));
  const mismatches = differences.filter((d) => d.offset > 2);
  if (mismatches.length || styleDifferences.length) {
    const mismatch = { theme, editorSize, mismatches, styleDifferences, preview, publicShape };
    warnings.push(mismatch);
    console.log("Preview mismatch", JSON.stringify(mismatch).slice(0, 1750));
  }
  return { canvas: editorSize, compared: differences.length, maxOffset, styleDifferences: styleDifferences.length };
}
let sample,
  stage = "";
try {
  await start(editor, id, 4);
  await button(editor.locator(".sidebar-tabs"),"글과 사진").click();
  await editor.locator("[data-field=name]").fill("온유 커피");
  await editor.locator("[data-field=tagline]").fill("커피와 구움과자가 있는 조용한 오후");
  await editor.locator(".cp-select select").selectOption("about");
  await editor
    .locator("[data-field=about]")
    .fill(
      "창가에 앉아 잠시 쉬어가기 좋은 동네 카페, 온유 커피입니다.\n취향에 맞는 커피와 갓 구운 빵을 준비합니다. 가볍게 들러 한 잔을 가져가셔도, 느긋하게 머무르셔도 좋아요.",
    );
  const mobile = await pageFor(390, 844);
  const pc = await pageFor();
  for (const [index, theme] of themes.entries()) {
    stage = theme;
    await chooseDesign(editor, index);
    if (index === 5) await screen(editor, "after-design");
    await button(editor, "미리보기").click();
    await pageReady(editor);
    const canvas = editor.locator(".work-canvas");
    const editorSize = await canvas.evaluate((e) => [e.clientWidth, e.clientHeight]);
    const preview = await getShape(editor);
    const previewStyle = await appearance(editor);
    assert(previewStyle[".pc-name"] && previewStyle[".fo-bio"] && previewStyle[".pc-image"]?.source);
    await canvas.screenshot({ path: scratch + "/_preview-" + theme + ".jpg", quality: 90, animations: "disabled" });
    const data = await publish(editor, id);
    assert.equal(data.published.layout.top, theme);
    if (!sample) sample = strip(data.published);
    assert.deepEqual(strip(data.published), sample);
    await pc.setViewportSize({ width: editorSize[0], height: editorSize[1] });
    await pc.goto("/" + id);
    await pageReady(pc);
    await pc.screenshot({ path: scratch + "/_published-" + theme + ".jpg", quality: 90, animations: "disabled" });
    const initial = await comparePreview(pc, theme, editorSize, preview, previewStyle);
    await mobile.goto("/" + id);
    await pageReady(mobile);
    const results = [];
    for (const w of widths) {
      stage = theme + " " + w;
      const p = w < 600 ? mobile : pc;
      await editor.setViewportSize({ width: w, height: heights(w) });
      await editor.waitForTimeout(170);
      const size = await canvas.evaluate((e) => {
        e.scrollTo({ top: 0, behavior: "instant" });
        return [e.clientWidth, e.clientHeight];
      });
      assert.equal(size[0], w);
      await p.setViewportSize({ width: size[0], height: size[1] });
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(160);
      await Promise.all([pageReady(editor), pageReady(p)]);
      const parity = await comparePreview(p, theme, size, await getShape(editor), await appearance(editor));
      if (w === 390) {
        await canvas.screenshot({
          path: scratch + "/_preview-mobile-" + theme + ".jpg",
          quality: 90,
          animations: "disabled",
        });
        await p.screenshot({
          path: scratch + "/_published-mobile-" + theme + ".jpg",
          quality: 90,
          animations: "disabled",
        });
      }
      await p.setViewportSize({ width: w, height: heights(w) });
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(140);
      await pageReady(p);
      const layout = await overlook(p);
      if (layout.extra || layout.overflow.length) warnings.push({ theme, w, layout });
      assert.equal(await p.locator(".fo-page h1").textContent(), "온유 커피");
      assert.equal(await p.locator(".fo-page .fo-frame").count(), data.published.projects.length);
      const shape = await getShape(p);
      const row = { ...layout, shape, parity };
      if (w === 390 || w === 1440) {
        const suffix = w === 390 ? "-mobile" : "";
        await screen(p, "design-" + theme + suffix);
        await p.evaluate(async () => {
          await Promise.all(
            Array.from(document.images).map((i) => {
              i.loading = "eager";
              return i.decode();
            }),
          );
        });
        await screen(p, "design-" + theme + suffix + "-full", true);
      } else await p.screenshot({ path: scratch + "/_" + theme + w + ".jpg", quality: 79, animations: "disabled" });
      if (w === 390 || w === 1440 || index === 0) row.nav = await checkNav(p);
      results.push(row);
    }
    await editor.setViewportSize({ width: 1440, height: 900 });
    await button(editor, "편집으로 돌아가기").click();
    all.push({
      theme,
      previewMatches: [initial, ...results.map((r) => r.parity)].every(
        (row) => row.maxOffset <= 2 && row.styleDifferences === 0,
      ),
      initial,
      editorSize,
      matchedAppearance: Object.keys(previewStyle),
      results,
    });
    console.log(theme, "done", warnings.length, "warnings", errors.length, "errors");
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  await writeFile(out + "/scenario-e.json", JSON.stringify({ id, themes: all, warnings, errors }, null, 2));
  console.log("themes verified", all.length, "warnings", JSON.stringify(warnings).slice(0, 1000));
} catch (e) {
  console.log("Fail", stage, (await editor.locator("body").innerText()).slice(0, 260));
  await screen(editor, "_theme-failure");
  for (const context of browser.contexts())
    for (const p of context.pages()) if (p !== editor) await screen(p, "_theme-fail" + p.viewportSize().width);
  throw e;
} finally {
  await browser.close();
}
