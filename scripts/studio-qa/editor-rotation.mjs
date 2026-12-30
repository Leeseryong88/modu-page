// Turn a phone during editing. The field value must survive even if its
// bottom sheet was folded before moving to the landscape layout.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture, go, saved, step, inspector } from "./editor-actions.mjs";

const label = process.env.QA_RUN || "rotation";
assert.match(label, /^[a-z0-9-]{1,40}$/);
const user = identity();
const context = await contextAt([320, 568]);
const page = await context.newPage();
const exceptions = [];
page.on("pageerror", (error) => exceptions.push(error.name));

async function resize(width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
  await page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  });
  await assertLayout(page, width + "x" + height);
}

async function landscape(width, height, stage) {
  await resize(width, height);
  await step(page, stage);
  if (stage === "review") {
    const dialog = page.locator(".publication-dialog");
    assert.ok((await dialog.boundingBox()).width > width * 0.8);
    await dialog.locator(".gs-next").scrollIntoViewIfNeeded();
    assert.ok(await dialog.locator(".gs-next").isVisible());
    return;
  }
  const metrics = await page.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
    const canvas = rect(".work-canvas");
    const editor = rect(".sidebar-body");
    return { page: canvas.height, tools: editor.height, overlap: canvas.right > editor.left + 1 };
  });
  assert.ok(
    metrics.page >= 175 && metrics.tools >= 135 && !metrics.overlap,
    stage + " " + JSON.stringify(metrics),
  );
  return metrics;
}

try {
  const original = await begin(page, { kind: "example", slug: "diver" }, user);
  await inspector(page);
  await landscape(568, 320, "hero");
  await resize(320, 568);
  await go(page, "menu");
  const title = page.locator('.gm-form [data-field="name"]');
  await title.tap();
  await title.fill("함께 걷는 바다");
  await resize(568, 320);
  await step(page, "menu");
  assert.equal(await title.inputValue(), "함께 걷는 바다");
  await title.tap();
  const name = "바다의 시간";
  await title.fill(name);
  await resize(320, 568);
  await title.waitFor();
  assert.equal(await title.inputValue(), name);
  await go(page, "hero");
  await step(page, "hero");
  const photo = page.locator(".work-canvas .slide-change-photo");
  const tagline = page.locator('.sidebar-body [data-field="tagline"]');
  let line;
  for (const [width, height] of [
    [568, 320],
    [640, 320],
    [667, 375],
    [701, 360],
    [812, 375],
    [844, 390],
    [932, 430],
  ]) {
    const metrics = await landscape(width, height, "hero");
    if (width === 568 || width === 844) await capture(page, label + "-" + width);
    await photo.tap();
    const back = page.locator(".share-cancel-pick");
    await page.locator(".library-upload").waitFor();
    await back.waitFor();
    await assertLayout(page, "사진 보관함 " + width);
    await back.tap();
    await step(page, "hero");
    await tagline.tap();
    line = "함께한 물속의 순간 " + width;
    await tagline.fill(line);
    await resize(height, width);
    await page
      .locator(
        '.sidebar-heading button[aria-label="편집 도구 접기"], .editor-sidebar button[aria-label="편집 도구 접기"]',
      )
      .first()
      .tap();
    await tagline.waitFor({ state: "hidden" });
    await inspector(page);
    await step(page, "hero");
    assert.equal(await tagline.inputValue(), line);
    assert.ok((await page.locator(".work-canvas").textContent()).includes(line));
    const current = await saved(page, original.ownerId, "hero");
    assert.deepEqual(current.draft, { ...original.draft, name, tagline: line });
    console.log("PASS rotation", width, height, metrics.page, metrics.tools);
  }
  // Force a refresh before the step change has reached the server.
  await context.setOffline(true);
  await go(page, "review");
  await landscape(568, 320, "review");
  const beforeReload = (await db.doc("sites/" + original.ownerId).get()).data();
  assert.equal(beforeReload.guide.current, "hero");
  await context.setOffline(false);
  await page.reload();
  await step(page, "review");
  const stored = await saved(page, original.ownerId, "review");
  assert.deepEqual(stored.draft, { ...original.draft, name, tagline: line });
  assert.equal(stored.revision, beforeReload.revision + 1);
  // Keep the authenticated session but remove editor storage, like another device.
  const state = await context.storageState({ indexedDB: true });
  for (const origin of state.origins) {
    origin.localStorage = origin.localStorage.filter((item) => !item.name.startsWith("modu:"));
  }
  const second = await contextAt([1440, 900], state);
  try {
    const desktop = await second.newPage();
    await desktop.goto("/dashboard/editor");
    await step(desktop, "review");
    assert.deepEqual(await saved(desktop, original.ownerId, "review"), stored);
    // A manually entered address IS unsaved work. Reopen the local copy
    // and check its exact value, without replacing the other fields.
    const address = "slow-sea-studio";
    const input = desktop.locator("#field-slug");
    await second.setOffline(true);
    await desktop.locator('.studio-save[aria-label*="오프라인"]').waitFor({ state: "attached" });
    await input.fill(address);
    await desktop.waitForFunction(
      (value) => Object.values(sessionStorage).some((item) => item.includes(value)),
      address,
    );
    await second.setOffline(false);
    await desktop.reload();
    await desktop.locator(".recovery-dialog").waitFor();
    assert.equal(await desktop.locator(".publication-dialog").count(), 0);
    await desktop.locator(".recovery-dialog").getByRole("button", { name: "이어서 편집하기" }).click();
    await step(desktop, "review");
    assert.equal(await input.inputValue(), address);
    const recovered = await saved(desktop, original.ownerId, "review");
    assert.equal(recovered.draftSlug, address);
    assert.deepEqual(recovered.draft, stored.draft);
    console.log("PASS recover edited address only");
  } finally {
    await second.close();
  }
  assert.deepEqual(exceptions, []);
  console.log("PASS folded tools, photo library, step and edits after rotation");
} catch (error) {
  process.exitCode = 1;
  console.error(
    "FAIL rotation",
    error.name,
    error.message.split("\n")[0].slice(0, 150),
    error.stack
      .split("\n")
      .filter((row) => row.includes("editor-rotation"))
      .map((row) => row.split("mjs:")[1]?.split(")")[0]),
  );
  await capture(page, label + "-failed").catch(() => {});
} finally {
  await context.close();
  try {
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
