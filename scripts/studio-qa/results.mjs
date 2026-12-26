import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const root = "docs/modu-studio/";
const data = async (file) => JSON.parse(await readFile(root + file + ".json", "utf8"));
const sizes = [320, 375, 390, 430, 768, 1024, 1440, 1920];
const looks = await data("scenario-e");
assert.equal(new Set(looks.themes.map((t) => t.theme)).size, 8);
assert.deepEqual(looks.warnings, []);
for (const look of looks.themes) {
  assert(look.previewMatches);
  assert.deepEqual(
    look.results.map((r) => r.width),
    sizes,
  );
  for (const row of look.results) {
    assert.equal(row.parity.canvas[0], row.width);
    assert(row.parity.compared >= 6 && row.parity.maxOffset <= 2);
    assert.equal(row.parity.styleDifferences, 0);
  }
}
const visitor = await data("after-visitor");
for (const row of visitor.rows) {
  assert.equal(row.coverRequests, 1);
  assert(row.coverInfo.height >= row.coverInfo.frameHeight);
  assert(row.serverHTMLWithoutJS && row.immutableScripts);
  assert.deepEqual(row.brokenResources, []);
  assert.deepEqual(row.matchedOwnerCode, []);
}
console.log("Compared 8 designs at 8 widths and verified public resources.");
const scenarios = {
  before: "modu-benchmark",
  after: "modu-benchmark",
  static: "modu-benchmark",
  modern: (await data("scenario-a")).id,
  many: (await data("scenario-d")).id,
};
scenarios["static-modern"] = scenarios.modern;
const emulation = await data("throttled");
const similar = new Set();
for (const { name, url } of emulation.stages) {
  assert.equal(new URL(url).hostname, "127.0.0.1");
  assert.equal(new URL(url).pathname, "/" + scenarios[name]);
  const rows = emulation.results.filter((r) => r.name === name);
  assert.deepEqual(rows.map((r) => r.run), [1, 2, 3]);
  for (const row of rows) {
    assert(row.fcpMs > 0 && row.lcpMs >= row.fcpMs && row.coverBytes > 0);
    assert.equal(row.coverRequests, 1);
    assert.equal(row.menuTested, name !== "static-modern");
    if (name !== "many") similar.add(row.coverBytes);
  }
}
assert.deepEqual(emulation.stages.map((s) => s.name), ["modern", "static-modern", "many"]);
assert.equal(similar.size, 1);
console.log("Checked nine network- and CPU-limited browser measurements.");
const readings = {};
const versions = new Set();
for (const [stage, slug] of Object.entries(scenarios)) {
  const { url, results } = await data(stage + "-performance");
  assert.equal(new URL(url).hostname, "127.0.0.1");
  assert.equal(new URL(url).pathname, "/" + slug, "Re-run Lighthouse for the site created by the current scenario");
  const deviceData = (readings[stage] = {});
  for (const device of ["mobile", "desktop"]) {
    const runs = results.filter((row) => row.device === device);
    assert.deepEqual(
      runs.map((r) => r.run),
      [1, 2, 3],
    );
    for (const row of runs) {
      versions.add(row.version);
      assert(row.images > 0 && row.CSS > 0);
      assert.equal(row.JS === 0, stage.startsWith("static"));
      for (const failure of row.resourceErrors ?? []) {
        assert.equal(stage, "before");
        assert.equal(failure, "404 /_vercel/insights/script.js");
      }
    }
    const metrics = {};
    for (const key of ["score", "FCP", "LCP", "CLS", "TBT", "bytes", "JS", "CSS", "images", "fonts", "requests"]) {
      const values = runs.map((row) => row[key]).sort((a, b) => a - b);
      assert(
        values.every((v) => Number.isFinite(v) && v >= 0),
        key,
      );
      metrics[key] = values[1];
    }
    deviceData[device] = metrics;
    console.log(
      stage,
      device,
      "score",
      metrics.score,
      "LCP",
      metrics.LCP,
      "CLS",
      metrics.CLS.toFixed(5),
      "JS",
      metrics.JS,
    );
  }
}
assert.equal(versions.size, 1, "Use the same Lighthouse version throughout");
const gallery = root + "gallery.html";
const html = await readFile(gallery, "utf8");
const tag = /<script type="application\/json" id="readings">[\s\S]*?<\/script>/;
assert(tag.test(html));
const next = html.replace(
  tag,
  () => '<script type="application/json" id="readings">' + JSON.stringify(readings) + "</script>",
);
if (process.argv.includes("--write")) await writeFile(gallery, next);
else assert(next === html, "Refresh the offline chart with node scripts/studio-qa/results.mjs --write");
