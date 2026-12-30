// Local HTML drag-and-drop and file drops have different destinations. Verify
// both by checking what actually reached the private draft in the emulator.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { begin, base, cleanup, closeQA, contextAt, identity, photos } from "./editor-fixtures.mjs";
import { capture, go, saved, assertLayout } from "./editor-actions.mjs";

async function fileDrop(target, indices) {
  const payloads = await Promise.all(
    indices.map(async (i) => (await readFile(photos[i])).toString("base64")),
  );
  await target.scrollIntoViewIfNeeded();
  await target.evaluate((el, data) => {
    const transfer = new DataTransfer();
    data.forEach((base64, i) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      transfer.items.add(new File([bytes], "dropped-" + i + ".webp", { type: "image/webp" }));
    });
    const rect = el.getBoundingClientRect();
    const options = {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      dataTransfer: transfer,
    };
    for (const type of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(type, options));
  }, payloads);
}

async function verify() {
  const user = identity();
  const context = await contextAt([1440, 956]);
  const p = await context.newPage(),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  const work = p.locator(".work-canvas");
  const slot = work.locator("[data-picture=hero]").first();
  const blank = work.locator("[data-part=hero] h1").first();
  const grid = p.locator(".library-grid button");
  const photo = work.locator(".free-frame");
  try {
    const first = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = first.ownerId;
    await go(p, "hero");
    await p.locator(".insert-ribbon").getByRole("button", { name: "사진 넣기" }).click();
    await grid.nth(3).waitFor();
    await fileDrop(p.locator(".library-upload"), [5, 6, 7]);
    await p.getByText("보관함에 3장 등록", { exact: true }).waitFor();
    const ids = await grid.locator("img").evaluateAll((nodes) => nodes.slice(0, 3).map((i) => i.src));
    const library = await saved(p, uid);
    assert.deepEqual(library.draft.hero, first.draft.hero);
    assert.deepEqual(library.draft.projects, first.draft.projects);
    await grid.first().dragTo(slot);
    const hero = (await saved(p, uid)).draft.hero;
    assert.ok(ids[0].includes(hero.id));
    assert.notEqual(hero.id, first.draft.hero.id);
    await grid.nth(1).dragTo(blank);
    await photo.waitFor();
    const one = (await saved(p, uid)).draft.objects[0];
    assert.ok(ids[1].includes(one.image.id));
    assert.equal(one.part, "hero");
    await grid.nth(2).dragTo(photo);
    const two = (await saved(p, uid)).draft.objects;
    assert.equal(two.length, 1);
    assert.ok(ids[2].includes(two[0].image.id));
    assert.deepEqual({ ...two[0], image: one.image }, one);
    await p.locator(".insert-ribbon").getByRole("button", { name: "완료" }).click();
    await p.route(
      base + "/api/media/upload",
      (r) => r.fulfill({ status: 503, json: { error: "사진을 등록할 수 없어요." } }),
      { times: 1 },
    );
    await fileDrop(blank, [10]);
    const retry = p.getByRole("button", { name: "미등록 1장 다시 시도" });
    await retry.waitFor();
    assert.deepEqual((await saved(p, uid)).draft.objects, two);
    await retry.click();
    await photo.nth(1).waitFor();
    const placed = await saved(p, uid);
    assert.equal(placed.draft.objects.length, 2);
    assert.deepEqual(placed.draft.objects[0], two[0]);
    assert.deepEqual(placed.draft.projects, first.draft.projects);
    await p.locator(".insert-ribbon").getByRole("button", { name: "완료" }).click();
    await p.locator(".gs-rail [data-step=projects]").click();
    const cell = work.locator("[data-part=projects] [data-picture]").first();
    await fileDrop(cell, [11, 12]);
    await p
      .getByText(/갤러리에 2장 추가/)
      .first()
      .waitFor();
    const gallery = await saved(p, uid);
    assert.deepEqual(gallery.draft.projects.slice(0, first.draft.projects.length), first.draft.projects);
    assert.equal(gallery.draft.projects.length, first.draft.projects.length + 2);
    assert.deepEqual(gallery.draft.objects, placed.draft.objects);
    await fileDrop(cell, [13]);
    await p.getByText("사진을 교체했어요.", { exact: true }).first().waitFor();
    const changed = await saved(p, uid);
    assert.notEqual(changed.draft.projects[0].image.id, first.draft.projects[0].image.id);
    assert.deepEqual(changed.draft.projects.slice(1), gallery.draft.projects.slice(1));
    assert.deepEqual(changed.draft.hero, hero);
    assert.deepEqual(changed.draft.objects, placed.draft.objects);
    await p.reload();
    await p.locator(".insert-ribbon").waitFor();
    const restored = await saved(p, uid);
    assert.deepEqual(restored.draft, changed.draft);
    await assertLayout(p, "drag file placement");
    assert.deepEqual(errors, []);
    console.log("PASS actual drag to hero, layer, new placement, upload retry and multi-file gallery");
  } catch (e) {
    await capture(p, "failed-drop").catch(() => {});
    console.error(
      "FAIL photo drop",
      e.message.slice(0, 210),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
      errors,
    );
    process.exitCode = 1;
  } finally {
    await context.close();
    await cleanup(user);
  }
}
try {
  await verify();
} finally {
  await closeQA();
}
