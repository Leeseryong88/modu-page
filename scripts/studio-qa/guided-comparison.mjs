// Confirm comparable inputs before running the performance suite on local demo servers.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

if (process.env.MODU_UX_QA !== "1") throw Error("Use the isolated guided QA directory");
const root = ".local/modu-qa/regression/";
const fixture = async (key) => {
  const data = JSON.parse(await readFile(root + "scenario-" + key + ".json", "utf8"));
  assert.match(data.id, /^[a-z0-9-]{3,30}$/);
  return data.id;
};
const [current = "3537", prior = "3540", plain = "3541", mode = "guided"] = process.argv.slice(2);
assert(["guided", "showcase"].includes(mode));
const showcase = mode === "showcase";
for (const port of [current, prior, plain]) assert.match(port, /^[0-9]{4,5}$/);
assert.equal(new Set([current, prior, plain]).size, 3);

async function get(port, path) {
  const origin = "http://127.0.0.1:" + port;
  const url = new URL(path, origin);
  assert.equal(url.origin, origin);
  const res = await fetch(url, {
    redirect: "error",
    headers: path.startsWith("/api/media/") ? { Accept: "image/avif,image/webp,*/*" } : {},
  });
  assert.equal(res.status, 200);
  return res;
}
async function sample(port, slug) {
  const doc = await (await get(port, "/" + slug)).text();
  const start = doc.indexOf('id="main"');
  const end = doc.lastIndexOf("</main>");
  assert(start > 0 && end > start);
  const body = doc.slice(start, end + 7);
  assert(body.includes("<h1"));
  const src = body.match(/<img[^>]*class="pc-image[^"]*"[^>]*src="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
  assert(src?.startsWith("/api/media/"));
  assert(!doc.includes("data-visits="));
  if (port === plain) assert(!doc.includes("<script"));
  else assert(doc.includes('id="modu-visitor"'));
  const photo = await get(port, src);
  assert(photo.headers.get("content-type")?.startsWith("image/"));
  const bytes = Buffer.from(await photo.arrayBuffer());
  assert(bytes.length > 1000);
  // The builder credit links to the local build that rendered the page.
  // Keep any other differences, including content links, visible to the assertion.
  const local = port === plain ? current : port;
  const credit = '<a href="http://127.0.0.1:' + local + '">이즈마이페이지';
  const footer = body.lastIndexOf("<footer");
  assert(footer >= 0 && body.indexOf(credit) > footer);
  const comparable = body.replace(credit, '<a href="http://127.0.0.1:' + current + '">이즈마이페이지');
  return { body, comparable, bytes };
}
const tests = [
  // For the new interactive pages the previous release did not implement the
  // experience. Compare its HTML only for sites authored with that release or earlier.
  {
    name: "representative",
    slug: await fixture("a"),
    ports: showcase ? [current, plain] : [prior, current, plain],
  },
  { name: "legacy", slug: "modu-benchmark", ports: [prior, current] },
  ...(showcase ? [{ name: "legacy-tabs", slug: "modu-legacy", ports: [prior, current] }] : []),
  { name: "many", slug: await fixture("d"), ports: [current] },
];
const report = [];
for (const { name, slug, ports } of tests) {
  const samples = [];
  for (const port of ports) samples.push(await sample(port, slug));
  for (const other of samples.slice(1)) {
    assert(other.comparable === samples[0].comparable, "Main markup differs for " + name);
    assert(other.bytes.equals(samples[0].bytes), "Cover source differs for " + name);
  }
  if (name === "representative") assert(samples.at(-2).body === samples.at(-1).body);
  report.push({
    name,
    ports,
    mainBytes: Buffer.byteLength(samples[0].body),
    coverSourceBytes: samples[0].bytes.length,
    visitorStatistics: false,
    ...(samples.length > 1 ? { equalMainExceptLocalFooterOrigin: true, equalCoverSource: true } : {}),
    ...(name === "representative" ? { exactMainMatchWithStatic: true } : {}),
  });
}
await writeFile(
  root + (showcase ? "showcase-" : "") + "comparison-inputs.json",
  JSON.stringify({ examples: report }, null, 2) + "\n",
);
console.log("Local benchmark inputs verified", report);
