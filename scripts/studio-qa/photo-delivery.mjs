import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { base, browser, engine, errors, out, pageFor, screen } from "./session.mjs";

// Compare the same published photos on two localhost builds connected to the
// same emulator. No owner session, original file URLs or photo IDs in the log.
try {
  assert.equal(process.env.MODU_UX_QA, "1");
  const from = process.argv[2];
  assert.match(from, /^\d{4,5}$/);
  const older = "http://127.0.0.1:" + from;
  assert.notEqual(older, base);
  const { id } = JSON.parse(await readFile(out + "/scenario-a.json", "utf8"));
  assert.match(id, /^[a-z0-9-]+$/);
  const records = [];
  for (const width of [390, 1440]) {
    const before = new Map();
    for (const [name, root] of [["before", older], ["after", base]]) {
      const page = await pageFor(width, width === 390 ? 844 : 900);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const responses = new Map();
      page.on("response", (r) => {
        if (r.request().resourceType() === "image") responses.set(r.url(), r);
      });
      const response = await page.goto(root + "/" + id);
      assert.equal(response.status(), 200);
      await page.locator(".fo-page[data-interactive]").waitFor();
      const gallery = page.locator("#projects");
      await gallery.scrollIntoViewIfNeeded();
      const photos = await gallery.locator("img").evaluateAll(async (images) =>
        Promise.all(images.map(async (image) => {
          image.loading = "eager";
          await image.decode();
          return { url: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight };
        })),
      );
      const rows = [];
      for (const photo of photos) {
        const link = new URL(photo.url);
        assert.equal(link.origin, root);
        if (link.searchParams.get("size") !== "thumb") continue;
        const source = responses.get(photo.url);
        assert.equal(source?.status(), 200);
        const buffer = await source.body();
        const { width: w, height: h } = await sharp(buffer).metadata();
        const info = { w, h, type: source.headers()["content-type"], bytes: buffer.length };
        const key = link.pathname + link.search;
        if (name === "before") before.set(key, info);
        else {
          const initial = before.get(key);
          assert.deepEqual([w, h], [initial.w, initial.h]);
          if (info.type !== initial.type) {
            assert.equal(info.type, "image/avif");
            assert.equal(initial.type, "image/webp");
            assert.equal(source.headers().vary.includes("Accept"), true);
          }
        }
        rows.push(info);
      }
      assert(rows.length && rows.length === before.size);
      const bytes = rows.reduce((sum, row) => sum + row.bytes, 0);
      if (name === "after" && engine === "msedge") {
        assert(rows.some((r) => r.type === "image/avif"));
        assert(bytes < records.at(-1).bytes);
      }
      await gallery.evaluate((e) => e.scrollIntoView({ block: "start", behavior: "instant" }));
      await screen(page, "delivery-" + engine + "-" + name + "-" + width);
      records.push({ name, width, count: rows.length, bytes, rows });
      console.log(engine, name, width, rows.length, bytes);
      await page.context().close();
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(out + "/delivery-" + engine + ".json", JSON.stringify({ engine, records, errors }, null, 2) + "\n");
} finally {
  await browser.close();
}
