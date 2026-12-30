import { layoutIssues } from "./editor-layout.mjs";
import assert from "node:assert/strict";
import { db, base, photos, out } from "./editor-fixtures.mjs";

export async function capture(p, name, dir = out) {
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: dir + "/" + name + ".jpg", quality: 88, animations: "disabled" });
}

export async function assertLayout(p, stage) {
  const failures = await p.evaluate(layoutIssues);
  assert.equal(failures.join(", "), "", stage + " " + failures.join(", "));
}

export async function go(p, id) {
  const jump = p.locator(".gs-jump");
  const small = await jump.isVisible();
  if (small) await jump.click();
  await p.locator((small ? ".gs-dialog" : ".gs-rail") + ' [data-step="' + id + '"]').click();
  await step(p, id);
}

export async function step(p, id) {
  await p.locator('.studio[data-guided="' + id + '"]').waitFor();
  if (!["overview", "menu", "review"].includes(id)) {
    await p.locator('.work-canvas .fo-selected[data-part="' + id + '"]').waitFor();
  }
  await assertLayout(p, id);
}

export async function advance(p, next, button = "next") {
  await p.locator(".gs-bottom .gs-" + button).click();
  await step(p, next);
}

export async function field(p, key, value, { expectFocus = false } = {}) {
  const selector = '.sidebar-body [data-field="' + key + '"]';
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
  await p.locator(".sidebar-body .content-panel").waitFor();
  return image;
}

export async function changeStructure(p, index, first) {
  const menu = p.locator('[data-menu-input="' + first + '"]');
  const link = p.locator('.work-canvas [data-menu="' + first + '"]');
  const item = menu.locator("xpath=ancestor::li[1]");
  const name = "우리 소식 " + (index + 1);
  await menu.fill("새 소식");
  await menu.fill(name);
  assert.equal(await link.textContent(), name);
  const eye = item.locator(".gm-name button").first();
  await eye.click();
  await link.waitFor({ state: "detached" });
  await eye.click();
  await link.waitFor({ state: "attached" });
  if (index % 2 === 0) {
    await p.locator(".gm-mode button").last().click();
    await p.locator('.work-canvas .fo-page[data-tabs="true"]').waitFor();
  }
  await p.locator(".gm-add").click();
  await p.getByLabel("새 메뉴 이름", { exact: true }).fill("특별 안내");
  await p.locator(".gm-new button").last().click();
  const added = p.locator('[data-menu-input^="block-"]').last();
  const section = await added.getAttribute("data-menu-input");
  assert.equal(await added.inputValue(), "특별 안내");
  const addedItem = added.locator("xpath=ancestor::li[1]");
  const options = addedItem.locator(".gm-options");
  await options.getByRole("button", { name: "위로" }).click();
  await options.getByRole("button", { name: "아래로" }).click();
  if (index % 2 === 0) {
    await options.locator("select").selectOption(first);
    assert.equal(await addedItem.getAttribute("data-nested"), "true");
    await options.locator("select").selectOption(section);
  }
  await addedItem.locator(".gm-target").click();
  await step(p, section);
  await field(p, "about", "작성 중인 임시 안내 " + index);
  await go(p, "menu");
  await addedItem.locator("[aria-expanded]").click();
  await options.getByRole("button", {name:"해당 영역 삭제하기"}).click();
  await added.waitFor({state:"detached"});
  const restore=p.locator('.gm-form [data-restore="'+section+'"]');
  assert.equal(await restore.locator("del").textContent(),"특별 안내");
  await restore.click();
  await addedItem.locator(".gm-target").click();
  await step(p,section);
  assert.equal(await p.locator('.sidebar-body [data-field="about"]').inputValue(),"작성 중인 임시 안내 "+index);
  await go(p,"menu");
  await addedItem.locator("[aria-expanded]").click();
  await options.getByRole("button", {name:"해당 영역 삭제하기"}).click();
  await restore.waitFor();
  await p.locator(".gm-mode button").first().click();
  assert.equal(await menu.inputValue(), name);
  return name;
}

export async function editEvent(p, index, title) {
  await p.locator(".schedule-builder [data-field]").first().click();
  const form = p.locator(".event-dialog");
  await form.getByLabel("일정 이름").fill(title);
  await form.getByLabel("종료일", { exact: false }).fill("");
  await form.getByLabel("시작일").fill("2031-08-" + String((index % 27) + 1).padStart(2, "0"));
  await form.getByLabel("종료 시각", { exact: false }).fill("14:30");
  await form.getByLabel("시작 시각", { exact: false }).fill("13:00");
  await form.getByLabel("장소", { exact: true }).fill("연습실 " + (index + 1));
  await form.locator("button[type=submit]").click();
  await form.waitFor({ state: "detached" });
}

export async function view(p, siteName) {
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
  await p.locator(".studio[data-guided]").waitFor();
}

export async function review(p) {
  const checks=p.locator('.gs-check:not([data-mandatory="true"])');
  assert.ok((await checks.count())>=2);
  assert.equal(await checks.locator("input").count(),0);
  const content=p.locator("#publish-site .content-check input");
  assert.equal(await content.count(),1);
  await content.check();
  for(const category of await checks.all()) assert.equal(await category.getAttribute("data-reviewed"),"true");
}

export async function publish(p, ownerId) {
  await saved(p, ownerId, "review");
  const dialog = p.locator(".inline-publish");
  const slug = "demo" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  await dialog.locator("#field-slug").fill(slug);
  await dialog.getByText("무료 구독 조건을 확인하고 시작합니다.", { exact: false }).waitFor();
  assert.equal(await dialog.locator(".review-sample").count(), 0, "reviewed once");
  assert.ok(await dialog.locator(".content-check input").isChecked());
  await dialog.locator(".trial-consent input").check();
  await saved(p,ownerId,"review");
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
