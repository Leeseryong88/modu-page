// Put the measured samples in the offline gallery. No remote requests or server needed.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../../docs/modu-ux/", import.meta.url);
const groups = ["prior", "guided", "plain", "many", "old", "compat"];
const selected = ["LCP", "FCP", "score", "CLS", "TBT", "bytes", "JS"];
const data = {};
for (const key of groups) {
  const file = new URL("qa/ux-" + key + "-performance.json", root);
  const { results } = JSON.parse(await readFile(file, "utf8"));
  assert.equal(results.length, 6);
  data[key] = {};
  for (const device of ["mobile", "desktop"]) {
    const entries = results.filter((r) => r.device === device);
    assert.deepEqual(entries.map((r) => r.run), [1, 2, 3]);
    data[key][device] = entries.map((r) => {
      assert.deepEqual(r.resourceErrors, []);
      const row = {};
      for (const field of selected) {
        assert(Number.isFinite(r[field]) && r[field] >= 0, "Missing metric " + field);
        row[field] = r[field];
      }
      return row;
    });
  }
}
const html = new URL("index.html", root);
const source = await readFile(html, "utf8");
const block = /<script id="lab-data" type="application\/json">[\s\S]*?<\/script>/g;
assert.equal(source.match(block)?.length, 1);
const output = source.replace(block, '<script id="lab-data" type="application/json">' + JSON.stringify(data) + "</script>");
if (output !== source) await writeFile(html, output);
console.log("Embedded 36 Lighthouse samples for local viewing.");
