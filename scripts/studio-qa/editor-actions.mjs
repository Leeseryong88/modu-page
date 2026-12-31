import { layoutIssues } from "./editor-layout.mjs";
import assert from "node:assert/strict";
import { db, base, photos, out } from "./editor-fixtures.mjs";

export async function capture(p, name, dir = out) {
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: dir + "/" + name + ".jpg", quality: 88, animations: "disabled" });
}

// For flows without injected server failures. Include secondary tabs and
// report only the API category, never route identifiers or query strings.
export function monitorServerErrors(context, errors) {
  context.on("response", (response) => {
    if (response.status() < 500 || !response.url().startsWith(base + "/")) return;
    const endpoint = new URL(response.url()).pathname.match(/^\/api\/[a-z-]+/)?.[0];
    errors.push(response.status() + " " + (endpoint ?? response.request().resourceType()));
  });
}

export async function assertLayout(p, stage) {
  const failures = await p.evaluate(layoutIssues);
  assert.equal(failures.join(", "), "", stage + " " + failures.join(", "));
}

export async function closeReview(p) {
  const dialog = p.locator(".publication-dialog");
  if (await dialog.isVisible()) {
    await dialog.locator(":scope > .dialog-close").click();
    await dialog.waitFor({ state: "detached" });
  }
}
export async function exampleDetails(p) {
  const list = p.locator(".gs-review .review-list");
  if ((await list.count()) && !(await list.evaluate((el) => el.open)))
    await list.locator(":scope > summary").click();
  const category = p.locator('.gs-check[data-category="replace"]');
  if ((await category.count()) && !(await category.evaluate((el) => el.open))) {
    await category.locator("summary").click();
  }
  return category;
}
export async function clearExamples(p) {
  const category = await exampleDetails(p);
  for (const name of ["후기 영역 삭제하기", "예시 연락처만 지우기"]) {
    const action = category.getByRole("button", { name, exact: true });
    if (await action.count()) await action.click();
  }
}
export async function openMap(p) {
  await closeReview(p);
  const jump = p.locator(".gs-jump");
  const small = await jump.isVisible();
  if (small && (await jump.getAttribute("aria-expanded")) !== "true") await jump.click();
  const map = p.locator((small ? ".gs-dialog" : ".gs-rail") + " .studio-map");
  await map.locator('[data-region="hero"]').waitFor();
  return map;
}
export async function openLayout(p, id) {
  const map = await openMap(p);
  const target = map.locator('[data-layout-for="' + id + '"]');
  assert.equal(await target.getAttribute("aria-haspopup"), "dialog");
  assert.equal(await p.locator(".work-canvas .slide-layout").count(), 0);
  if (await p.evaluate(() => navigator.maxTouchPoints > 0)) await target.tap();
  else await target.click();
  await p.locator('.slide-comparison[data-compare="layout"]').waitFor();
  await p.locator(".studio-map-dialog").waitFor({ state: "detached" });
}

export async function inspector(p) {
  if (await p.locator(".studio:is([data-slide=menu],[data-slide=review])").count()) return;
  const toggle = p.locator(".slide-tabs button").first();
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-pressed")) !== "true")
    await toggle.click();
  await p.locator(".sidebar-body .content-panel").waitFor();
}
export async function go(p, id, inspect = true) {
  const map = await openMap(p);
  await map.locator('[data-step="' + id + '"]').click();
  await step(p, id);
  if (inspect) await inspector(p);
}
export async function step(p, id) {
  const current = p.locator('.studio[data-free][data-slide="' + id + '"]');
  await current.waitFor();
  const canvas = current.locator(".work-canvas");
  if (id === "review") {
    await p.locator('.publication-dialog[role="dialog"] .gs-review').waitFor();
    assert.equal(await current.locator(".editor-sidebar .gs-review").count(), 0);
    await canvas.locator(".fo-header").waitFor();
  } else if (id === "menu") {
    await canvas.locator(".fo-header").waitFor();
    await canvas.locator(".gm-form").waitFor();
    assert.equal(await canvas.locator("[data-part],.fo-footer").count(), 0);
  } else {
    await canvas.locator('.fo-selected[data-part="' + id + '"]').waitFor();
    assert.deepEqual(
      await canvas.locator("[data-part]").evaluateAll((list) => list.map((el) => el.dataset.part)),
      [id],
    );
    assert.equal(await canvas.locator(".fo-header,.fo-footer").count(), 0);
  }
  await assertLayout(p, id);
}

export async function addSlide(p, after, kind, purpose = "share") {
  const map = await openMap(p);
  if (p.viewportSize().width < 1024) await map.locator(".strip-add").click();
  await map.locator('[data-after="' + after + '"]').click();
  await p.locator('[data-slide-type="' + kind + '"]').click();
  if (kind === "schedule") await p.locator('.slide-purpose [data-purpose="' + purpose + '"]').click();
  const slide = p.locator(
    '.work-canvas [data-part="' + kind + '"],.work-canvas [data-part^=block-].fo-section-' + kind,
  );
  await slide.waitFor();
  const id = await slide.getAttribute("data-part");
  await step(p, id);
  return id;
}
// An edge target also exercises automatic scrolling while the pointer is held.
export async function dragSlide(p, from, to, touch, cancel = false) {
  const edge = to === "start" || to === "end";
  await from.scrollIntoViewIfNeeded();
  if (!edge) await to.scrollIntoViewIfNeeded();
  const a = await from.boundingBox();
  const b = await (edge ? p.locator(".strip-viewport") : to).boundingBox();
  const x = a.x + a.width / 2,
    y = a.y + a.height / 2,
    dy = b.y + (to === "start" ? 6 : to === "end" ? b.height - 6 : b.height / 2) - y;
  const session = touch ? await p.context().newCDPSession(p) : null;
  const send = (type, points) => session.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  try {
    if (touch) await send("touchStart", [{ x, y }]);
    else {
      await p.mouse.move(x, y);
      await p.mouse.down();
    }
    for (let i = 1; i <= 8; i++) {
      if (touch) await send("touchMove", [{ x, y: y + (dy * i) / 8 }]);
      else await p.mouse.move(x, y + (dy * i) / 8);
    }
    await p.locator(".strip-lines .strip-insertion").waitFor({ state: "attached" });
    if (edge) {
      await p.waitForFunction((up) => {
        const box = document.querySelector(".strip-viewport");
        return up ? box.scrollTop < 1 : box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
      }, to === "start");
    }
    if (cancel) await p.keyboard.press("Escape");
    if (touch) await send("touchEnd", []);
    else await p.mouse.up();
  } finally {
    await session?.detach();
  }
}

export async function manage(p, action) {
  await p.locator(".slide-options").click();
  await p.locator(".single-slide").getByRole("button", { name: action, exact: true }).click();
}
export async function field(p, key, value, { expectFocus = false } = {}) {
  if (key.startsWith("menu.")) return rename(p, key.slice(5), value);
  if (!expectFocus) await inspector(p);
  const selector =
    ((await p.locator(".gm-form").count()) ? ".gm-form" : ".sidebar-body") + ' [data-field="' + key + '"]';
  const input = p.locator(selector);
  if (expectFocus) {
    // Canvas actions and newly added items open their own row on the
    // next frame. Do not click the summary and close it again.
    await p.locator(selector + ":focus").waitFor();
  } else {
    // Ordinary edits may be inside a manually collapsed row.
    await input.waitFor({ state: "attached" });
    const panel = input.locator("xpath=ancestor::details[1]");
    if ((await panel.count()) && (await panel.getAttribute("open")) === null)
      await panel.locator(":scope > summary").click();
  }
  await input.fill(value);
  assert.equal(await input.inputValue(), value, "field " + key);
}

export async function saved(p, uid, id) {
  await p.locator('.studio-save[aria-label*="저장 완료"]').waitFor({ state: "attached", timeout: 28000 });
  const doc = await db.doc("sites/" + uid).get();
  const data = doc.data();
  assert.ok(data?.draft);
  if (id) assert.equal(data.guide?.current, id, "saved step");
  return data;
}

export async function upload(p, trigger, index, { touch = false } = {}) {
  if (touch) await trigger.tap();
  else await trigger.click();
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/media/upload"),
    p.locator(".sidebar-body .library-upload input[type=file]").setInputFiles(photos[index % photos.length]),
  ]);
  assert.equal(
    response.status() >= 200 && response.status() < 300,
    true,
    "photo upload " + response.status(),
  );
  const image = await response.json();
  assert.ok(image.id);
  await p.locator(".library-upload").waitFor({ state: "detached" });
  await inspector(p);
  return image;
}

export async function labelTools(p, id) {
  const map = await openMap(p);
  if (!(await map.locator('[data-menu-input="' + id + '"]').count())) {
    await map.locator('[data-rename="' + id + '"]').click();
  }
  const box = map.locator('[data-label="' + id + '"] .strip-editor');
  await box.waitFor();
  return box;
}

export async function closeMap(p) {
  if (await p.locator(".studio-map-dialog").count()) {
    await p.locator(".studio-map-dialog .dialog-close").click();
    await p.locator(".studio-map-dialog").waitFor({ state: "detached" });
  }
}

export async function rename(p, id, title) {
  const box = await labelTools(p, id);
  const input = box.locator("input");
  await input.fill(title);
  assert.equal(await input.inputValue(), title);
  await box.locator(".strip-done").click();
  await closeMap(p);
}

export async function restoreSlide(p, id) {
  const map = await openMap(p);
  const row = map.locator('[data-removed="' + id + '"]');
  await row.locator("del").click();
  await row.locator(".removed-settings").waitFor();
  const dialog = p.locator(".removed-dialog");
  assert.equal(
    await dialog.count(),
    0,
    "pressing the crossed-out label shouldn't open settings or restore it",
  );
  await row.locator(".removed-settings").click();
  await dialog.getByRole("button", { name: "복구", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await row.waitFor({ state: "detached" });
  await closeMap(p);
}

export async function changeStructure(p, index, first) {
  const link = p.locator('.work-canvas [data-menu="' + first + '"]');
  const name = "우리 소식 " + (index + 1);
  const tools = await labelTools(p, first);
  const menu = tools.locator("input");
  await menu.fill("새 소식");
  await menu.fill(name);
  assert.equal(await link.textContent(), name);
  const eye = tools.locator(".strip-visibility");
  await eye.click();
  await link.waitFor({ state: "detached" });
  await eye.click();
  await link.waitFor({ state: "attached" });
  await tools.locator(".strip-done").click();
  await closeMap(p);
  const section = await addSlide(p, first, "about");
  const extra = await labelTools(p, section);
  await extra.locator("input").fill("특별 안내");
  await extra.locator(".strip-done").click();
  const handle = (await openMap(p)).locator('[data-label="' + section + '"] .strip-grip');
  await handle.press("Alt+ArrowUp");
  await handle.press("Alt+ArrowDown");
  await closeMap(p);
  await field(p, "about", "작성 중인 임시 안내 " + index);
  await go(p, "menu");
  const added = p.locator('.work-canvas [data-menu="' + section + '"]');
  assert.equal(await added.textContent(), "특별 안내");
  const settings = await labelTools(p, section);
  await settings.locator(".strip-remove").click();
  await added.waitFor({ state: "detached" });
  const map = await openMap(p);
  const restore = map.locator('[data-removed="' + section + '"]');
  assert.equal(await restore.locator("del").textContent(), "특별 안내");
  await restoreSlide(p, section);
  await go(p, section);
  assert.equal(
    await p.locator('.sidebar-body [data-field="about"]').inputValue(),
    "작성 중인 임시 안내 " + index,
  );
  await manage(p, "해당 영역 삭제하기");
  await go(p, "menu");
  assert.equal(await link.textContent(), name);
  return name;
}

export async function editEvent(p, index, title) {
  await inspector(p);
  await p.locator('.schedule-builder [data-field^="schedule."]').first().click();
  const form = p.locator(".event-dialog");
  await form.getByLabel("일정 이름").fill(title);
  const multiple = form.getByRole("button", { name: "여러 날" });
  if (await multiple.getAttribute("aria-pressed") === "true") await multiple.click();
  await form.getByLabel("시작일").fill("2031-08-" + String((index % 27) + 1).padStart(2, "0"));
  await form.getByLabel("종료 시각", { exact: false }).fill("14:30");
  await form.getByLabel("시작 시각", { exact: false }).fill("13:00");
  await form.getByLabel("장소", { exact: true }).fill("연습실 " + (index + 1));
  await form.locator("button[type=submit]").click();
  await form.waitFor({ state: "detached" });
}

export async function view(p, siteName) {
  const fromReview = await p.locator(".publication-dialog").isVisible();
  if (fromReview) await closeReview(p);
  await p.locator(".work-bar .button").click();
  await p.locator(".studio[data-full-preview]").waitFor();
  const canvas = p.locator(".work-canvas");
  for (const [label, minimum] of [
    ["데스크톱", 1024],
    ["태블릿", 758],
    ["모바일", 290],
  ]) {
    await p.getByRole("button", { name: label + " 화면", exact: true }).click();
    const display = await canvas
      .locator(".business-site")
      .evaluate((el) => ({ width: el.offsetWidth, text: el.textContent }));
    assert.ok(display.width >= minimum, label + " width=" + display.width);
    if (label === "모바일") {
      const outer = p.viewportSize().width;
      assert.equal(display.width, outer <= 700 ? outer : 390);
    }
    if (siteName) assert.ok(display.text.includes(siteName), "visitor preview should have the new name");
    await assertLayout(p, "preview " + label);
  }
  await p.locator(".work-bar .button").click();
  await p.locator(".studio[data-free][data-slide]").waitFor();
  if (fromReview) {
    await p.locator(".studio-publish").click();
    await step(p, "review");
  }
}

export async function review(p) {
  const checks = p.locator(".publication-dialog .gs-check");
  assert.ok((await checks.count()) >= 2);
  assert.equal(await checks.locator("input").count(), 0);
  const content = p.locator("#publish-site .content-check input");
  assert.equal(await content.count(), 1);
  assert.equal(await p.locator(".publication-dialog input[type=checkbox]").count(), 1);
  await content.check();
  for (const category of await checks.all())
    assert.equal(await category.getAttribute("data-reviewed"), "true");
}

export async function publish(p, ownerId) {
  await saved(p, ownerId, "review");
  const dialog = p.locator(".publication-dialog");
  const slug = "demo" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  await dialog.locator("#field-slug").fill(slug);
  await dialog.getByText("오늘 0원 · 첫 한 달 무료").waitFor();
  assert.equal(await dialog.locator(".review-sample").count(), 0, "reviewed once");
  assert.ok(await dialog.locator(".content-check input").isChecked());
  assert.equal(await dialog.locator("input[type=checkbox]").count(), 1);
  await saved(p, ownerId, "review");
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/publish"),
    p.locator(".gs-bottom .gs-next").click(),
  ]);
  assert.equal(response.status(), 200);
  await p.locator(".publication-result").waitFor();
  const site = await response.json();
  const live = (await db.doc("publicSites/" + slug).get()).data();
  assert.equal(live.ownerId, ownerId);
  assert.deepEqual(live.content, site.published);
  assert.ok(!("exampleOrigin" in live || "guide" in live || "draft" in live || "lastDraftWrite" in live));
  assert.equal(site.lastDraftWrite, undefined);
  return { live, site };
}
