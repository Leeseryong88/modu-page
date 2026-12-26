// Rebuild the screenshot set from the isolated QA directory and test the offline viewer.
import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";
const output = "docs/modu-showcase",
  root = ".local/modu-qa";
const widths = [320, 375, 390, 430, 768, 1024, 1440, 1920];
const keys = ["cinema", "ocean", "studio", "motion", "press", "bloom", "archive", "noir"];
const ids = ["chef", "diver", "director", "trainer", "cafe", "florist", "photographer", "interior"];
const frames = new Map();
const collect = (source, names) => names.forEach((name) => frames.set(name, source));
for (const width of [390, 1440]) {
  const small = width === 390;
  collect("showcase", [
    ...[
      "home",
      "old-home",
      "gallery",
      "old-gallery",
      "choice-chef",
      "inquiry",
      "detail-interior",
      "detail-director",
    ].map((stem) => stem + "-" + width),
    ...ids.map((key) => "site-" + key + "-" + width),
    ...["chef", "florist", "interior"].flatMap((key) =>
      ["old", "new"].map((step) => step + "-case-" + key + "-" + width),
    ),
  ]);
  collect("regression", [
    small ? "before-mobile" : "before-editor",
    small ? "after-mobile-editor" : "after-editor",
    "guided-" + width + "-quick",
    "guided-" + width + "-map",
    "sample-names-msedge-" + width,
    ...keys.map((key) => "design-" + key + (small ? "-mobile" : "")),
    ...["writing", "palette", "publish-check", "sample-photos", "list", "preview"].map(
      (key) => "version-" + width + "-" + key,
    ),
  ]);
}
if (process.argv.includes("copy")) {
  await mkdir(output + "/screens", { recursive: true });
  for (const [name, source] of frames) {
    const path = root + "/" + source + "/" + name + ".jpg";
    const info = await sharp(path).metadata();
    assert(info.width >= 320 && info.height >= 500, name);
    await copyFile(path, output + "/screens/" + name + ".jpg");
  }
}
// Include only the numerical local Lighthouse observations. The gallery
// opens from disk without a development server or network access.
const measures = ["score", "FCP", "LCP", "CLS", "TBT", "JS", "bytes"];
const views = {
  last: ["prior", "final-legacy", "final-cover", "final-second", "final-static", "final-many"],
  changes: ["modern", "final-cover", "recheck", "final-second", "many", "final-many"],
  first: ["prior", "current", "modern", "recheck", "plain", "many"],
};
const stages = [...new Set(Object.values(views).flat())];
const source = output + "/compare.html";
const results = {};
for (const stage of stages) {
  const file = output + "/qa/showcase-" + stage + "-performance.json";
  const run = JSON.parse(await readFile(file, "utf8"));
  assert.equal(new URL(run.url).hostname, "127.0.0.1");
  assert.equal(run.results.length, 6);
  results[stage] = {};
  for (const device of ["mobile", "desktop"]) {
    const samples = run.results.filter((e) => e.device === device);
    assert.deepEqual(
      samples.map((e) => e.run),
      [1, 2, 3],
    );
    results[stage][device] = samples.map((s) => {
      assert.deepEqual(s.resourceErrors, []);
      const values = {};
      for (const field of measures) {
        assert(Number.isFinite(s[field]) && s[field] >= 0, stage + " " + field);
        values[field] = s[field];
      }
      return values;
    });
  }
}
if (process.argv.includes("measure")) {
  const html = await readFile(source, "utf8");
  const block = /<script id="lab-data" type="application\/json">[\s\S]*?<\/script>/g;
  assert.equal(html.match(block)?.length, 1);
  const next = html.replace(
    block,
    '<script id="lab-data" type="application/json">' + JSON.stringify(results) + "</script>",
  );
  if (next !== html) await writeFile(source, next);
}
const portable = process.argv.includes("portable");
let viewer = pathToFileURL(resolve(source)).href;
if (portable) {
  const pictures = {};
  for (const file of frames.keys()) {
    const image = await readFile(output + "/screens/" + file + ".jpg");
    pictures[file] = "data:image/jpeg;base64," + image.toString("base64");
  }
  const html = await readFile(source, "utf8");
  const tag = /<script id="screens" type="application\/json">[\s\S]*?<\/script>/g;
  assert.equal(html.match(tag)?.length, 1);
  const exportPath = root + "/모두페이지-전후-비교.html";
  await mkdir(root, { recursive: true });
  await writeFile(
    exportPath,
    html
      .replace(tag, '<script id="screens" type="application/json">' + JSON.stringify(pictures) + "</script>")
      .replace(
        'href="REPORT.md"',
        'href="https://github.com/Leeseryong88/modu-page/blob/main/docs/modu-showcase/REPORT.md"',
      ),
  );
  viewer = pathToFileURL(resolve(exportPath)).href;
}
await mkdir(root + "/showcase", { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const observed = new Set(),
  failures = [];
try {
  const p = await browser.newPage({ locale: "ko-KR" });
  p.setDefaultTimeout(9000);
  await p.route(/^https?:/, (route) => {
    failures.push(route.request().url());
    return route.abort();
  });
  p.on("pageerror", (err) => failures.push(err.message));
  p.on("console", (msg) => {
    if (msg.type() === "error") failures.push(msg.text());
  });
  await p.goto(viewer);
  const inspect = async () =>
    p.evaluate(() => ({
      extra: document.documentElement.scrollWidth - innerWidth,
      overflow: [...document.querySelectorAll("main button,dialog[open] nav button,figcaption")]
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
        .map((el) => el.textContent),
    }));
  for (const width of widths) {
    await p.setViewportSize({ width, height: width <= 430 ? 755 : 900 });
    for (const tab of ["change", "cases", "examples", "same", "editing"]) {
      await p.locator('button[data-set="' + tab + '"]').click();
      for (const size of ["desktop", "phone"]) {
        await p.locator('button[data-size="' + size + '"]').click();
        const files = await p.locator("figure img").evaluateAll(async (imgs, standalone) => {
          await Promise.all(imgs.map((el) => el.decode()));
          return imgs.map((el) => {
            if (standalone !== el.src.startsWith("data:image/jpeg;base64,")) throw Error("Unexpected source");
            return el.dataset.file;
          });
        }, portable);
        for (const f of files) observed.add(f);
        assert.equal(files.length, { change: 6, cases: 6, examples: 12, same: 8, editing: 9 }[tab]);
        assert.deepEqual(await inspect(), { extra: 0, overflow: [] }, width + " " + tab + " " + size);
        const btn = p.locator("figure button").first();
        await btn.click();
        await p.locator("dialog[open] img").evaluate((el) => el.decode());
        const fits = await p
          .locator("#zoom")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
        assert(fits, "Image not contained at " + width + " " + tab + " " + size);
        await p.keyboard.press("ArrowRight");
        assert.equal(await p.locator("dialog img").getAttribute("data-file"), files[1]);
        await p.locator("#scale").click();
        assert.equal(await p.locator("#zoom").getAttribute("data-actual"), "true");
        assert(
          await p.locator("dialog img").evaluate(async (el) => {
            await el.decode();
            return el.clientWidth === el.naturalWidth && el.clientHeight === el.naturalHeight;
          }),
        );
        await p.locator("#scale").click();
        await p.locator("#prev").click();
        await p.locator("dialog img").evaluate((el) => el.decode());
        assert.equal(await p.locator("dialog img").getAttribute("data-file"), files[0]);
        assert.deepEqual(await inspect(), { extra: 0, overflow: [] });
        await p.keyboard.press("Escape");
        assert(await btn.evaluate((el) => el === document.activeElement));
        if ((width === 390 || width === 1440) && size === (width === 390 ? "phone" : "desktop")) {
          await p.evaluate(() => window.scrollTo(0, 0));
          await p.screenshot({ path: root + "/showcase/report-" + tab + "-" + width + ".jpg", quality: 86 });
        }
      }
    }
    await p.locator('button[data-set="performance"]').click();
    for (const [size, device] of [
      ["desktop", "desktop"],
      ["phone", "mobile"],
    ]) {
      await p.locator('button[data-size="' + size + '"]').click();
      for (const sample of ["first", "changes", "last"]) {
        await p.locator("#sample").selectOption(sample);
        const selected = views[sample];
        for (const metric of ["score", "FCP", "TBT", "JS", "bytes", "CLS", "LCP"]) {
          await p.locator("#metric").selectOption(metric);
          const rows = await p
            .locator("#chart .series")
            .evaluateAll((items) =>
              items.map((el) => [
                el.dataset.key,
                Number(el.querySelector("b").dataset.median),
                el.dataset.missed,
                el.querySelectorAll("small strong").length,
                el.querySelector("small span")?.textContent ?? "",
              ]),
            );
          assert.equal(rows.length, selected.length);
          for (const [i, stage] of selected.entries()) {
            const values = results[stage][device].map((s) => s[metric]).sort((a, b) => a - b);
            const failed = values.filter((v) =>
              metric === "LCP" ? v > 2500 : metric === "score" ? v < 90 : metric === "CLS" && v > 0.1,
            ).length;
            assert.deepEqual(rows[i], [
              stage, values[1], String(failed >= 2), failed, failed ? "3회 중 " + failed + "회 목표 미달" : "",
            ]);
          }
          assert.deepEqual(await inspect(), { extra: 0, overflow: [] }, width + " " + metric);
        }
      }
      if ((width === 390 && size === "phone") || (width === 1440 && size === "desktop")) {
        await p.locator("#metrics").evaluate((el) => el.scrollIntoView());
        await p.screenshot({ path: root + "/showcase/report-performance-" + width + ".jpg", quality: 86 });
      }
    }
    console.log("report", width);
  }
  assert.deepEqual(observed, new Set(frames.keys()));
  assert.deepEqual(failures, []);
  console.log("Verified", observed.size, "local screenshots and", stages.length * 6, "Lighthouse runs across 7 metrics.");
} finally {
  await browser.close();
}
