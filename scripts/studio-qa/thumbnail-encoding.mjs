import assert from "node:assert/strict";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

// Offline comparison of encoders on the project's own example images. Do
// not read a customer gallery. File-body bytes exclude response headers.
const assets = "public/images/showcase";
const dir = ".local/modu-qa/regression";
const samples = [];
for (const path of (await readdir(assets)).sort()) {
  if (!path.endsWith(".webp")) continue;
  const original = await readFile(assets + "/" + path);
  const { width, height } = await sharp(original).metadata();
  if (Math.max(width, height) > 640) continue;
  const input = sharp(original).resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true });
  const rgb = await sharp(original).removeAlpha().raw().toBuffer();
  async function test(format, settings) {
    const started = performance.now();
    const data = await input.clone()[format](settings).toBuffer();
    const ms = performance.now() - started;
    const { data: result, info } = await sharp(data).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, result.length], [width, height, rgb.length]);
    let error = 0;
    for (let i = 0; i < rgb.length; i++) error += (rgb[i] - result[i]) ** 2;
    const psnr = 10 * Math.log10((255 ** 2 * rgb.length) / error);
    return { bytes: data.length, ms: +ms.toFixed(2), psnr: +psnr.toFixed(2) };
  }
  samples.push({
    path,
    originalBytes: original.length,
    webp80: await test("webp", { quality: 80 }),
    avif60: await test("avif", { quality: 60, effort: 2 }),
  });
}
assert(samples.length);
function stats(key) {
  const sum = (attr) => samples.reduce((total, row) => total + row[key][attr], 0);
  return { bytes: sum("bytes"), avgMs: sum("ms") / samples.length, avgPSNR: sum("psnr") / samples.length };
}
const result = {
  comparison: "WebP 80 and AVIF 60 (effort 2), sharp, RGB, no enlargement",
  assets,
  scope: "Long edge <= 640 px. File body bytes. Timings are not production timings.",
  total: samples.length,
  webp80: stats("webp80"),
  avif60: stats("avif60"),
  samples,
};
console.log("Compared", result.total, "images", result.webp80, result.avif60);
await mkdir(dir, { recursive: true });
await writeFile(dir + "/thumbnail-encoding.json", JSON.stringify(result, null, 2) + "\n");
