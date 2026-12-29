// Exercise the real upload queue at its limit. Extra files must stay in the
// owner's library. The original pictures and their captions must stay intact.
import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, db, identity, photos } from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, saved, step } from "./editor-actions.mjs";

const user = identity();
const context = await contextAt([390, 844]);
const p = await context.newPage();
const errors = [],
  uploads = [];
const run = process.env.QA_RUN || "gallery";
assert.match(run, /^[a-z0-9-]{1,40}$/);
p.on("pageerror", (e) => errors.push(e.name));
p.on("response", (r) => {
  if (r.url() === base + "/api/media/upload") uploads.push(r);
});
let stage = "choose";
try {
  const site = await begin(p, { kind: "example", slug: "photographer" }, user);
  const originals = site.draft.projects;
  await go(p, "projects");
  await saved(p, site.ownerId, "projects");
  await p.locator(".content-panel button.cp-add").click();
  const input = p.locator(".library-upload input[type=file]");
  stage = "limit";
  const files = photos.slice(0, 60);
  assert.equal(files.length, 60);
  await input.setInputFiles(photos.slice(0, 61));
  await p.getByText("한 번에 최대 60장까지 선택하세요.").waitFor();
  assert.equal(uploads.length, 0);
  stage = "upload";
  await input.setInputFiles(files);
  await p
    .locator(".sidebar-body")
    .getByText("보관함에 60장 등록", { exact: false })
    .waitFor({ timeout: 150000 });
  assert.equal(uploads.length, 60);
  const ids = new Set();
  for (const response of uploads) {
    assert.equal(response.status(), 200);
    ids.add((await response.json()).id);
  }
  assert.equal(ids.size, 60);
  await p.locator(".gs-bottom .gs-next").click();
  await p.waitForFunction(() => document.querySelectorAll(".sidebar-body .cp-row").length === 60);
  stage = "library";
  const full = await saved(p, site.ownerId, "projects");
  assert.deepEqual(full.draft.projects.slice(0, originals.length), originals);
  assert.equal(full.draft.projects.length, 60);
  const after = full.draft.projects.slice(originals.length);
  for (const row of after) assert.ok(ids.has(row.image.id));
  assert.equal(new Set(after.map((r) => r.image.id)).size, after.length);
  const media = await db.collection("sites/" + site.ownerId + "/media").get();
  const ready = media.docs.filter((d) => ids.has(d.id) && d.get("library") && d.get("state") === "ready");
  assert.equal(ready.length, 60);
  assert.deepEqual(full.draft.hero, site.draft.hero);
  stage = "edit";
  await assertLayout(p, "gallery");
  await field(p, "projects.59.title", "전시 마지막 날에 찍은 작업실");
  await field(p, "projects.59.description", "저녁 무렵의 자연광");
  await p.locator(".sidebar-body .cp-row").last().getByRole("button", { name: /위로/ }).click();
  const arranged = await saved(p, site.ownerId, "projects");
  assert.equal(arranged.draft.projects[58].title, "전시 마지막 날에 찍은 작업실");
  assert.equal(arranged.draft.projects[58].description, "저녁 무렵의 자연광");
  assert.equal(arranged.draft.projects[58].image.id, full.draft.projects[59].image.id);
  assert.deepEqual(arranged.draft.projects.slice(0, 58), full.draft.projects.slice(0, 58));
  stage = "preview";
  await p.locator(".work-bar .button").click();
  const gallery = p.locator(".work-canvas [data-part=projects]");
  const more = gallery.locator(".gallery-more");
  for (const amount of [12, 24, 36, 48]) {
    await more.waitFor();
    assert.equal(await gallery.locator(".fo-frame").count(), amount);
    await more.click();
  }
  assert.equal(await gallery.locator(".fo-frame").count(), 60);
  assert.equal(await more.count(), 0);
  const selected = gallery.getByAltText("전시 마지막 날에 찍은 작업실");
  await selected.scrollIntoViewIfNeeded();
  await selected.evaluate((photo) => photo.decode());
  await assertLayout(p, "full gallery preview");
  stage = "reload";
  await p.reload();
  await step(p, "projects");
  assert.deepEqual((await saved(p, site.ownerId)).draft, arranged.draft);
  assert.deepEqual(errors, []);
  console.log(
    "PASS 60 photos",
    originals.length,
    "originals",
    after.length,
    "inserted",
    60 - after.length,
    "extra kept",
  );
} catch (e) {
  console.error(
    "FAIL gallery",
    stage,
    e.name,
    e.message.split("\n")[0].slice(0, 140),
    e.stack
      .split("\n")
      .filter((line) => line.includes("editor-gallery"))
      .map((s) => s.split("mjs:")[1]?.split(")")[0]),
  );
  process.exitCode = 1;
  await capture(p, run + "-gallery").catch(() => {});
} finally {
  await context.close();
  try {
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
