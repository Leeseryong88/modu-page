import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, db, identity, sizes } from "./editor-fixtures.mjs";
import { assertLayout, capture, go, saved, step } from "./editor-actions.mjs";

async function check(size) {
  const [width] = size,
    user = identity(),
    ctx = await contextAt(size),
    p = await ctx.newPage();
  const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
  let stage = "start";
  const errors = [],
    requests = [];
  const canvas = p.locator(".work-canvas");
  const settings = canvas.locator(".inquiry-settings");
  const form = canvas.locator(".inquiry-form[inert]");
  async function readOnlyLayout() {
    await form.waitFor();
    assert.equal(await canvas.locator("form.inquiry-form, .inquiry-submit:enabled").count(), 0);
    assert.equal(await form.locator("input:enabled,select:enabled,textarea:enabled").count(), 0);
    const fields = form.locator("input:not([name=website]),select,textarea,.inquiry-submit");
    assert.equal(await fields.count(), 7);
    for (const item of await fields.all()) {
      assert.ok(await item.isVisible(), "all visitor fields visible");
      assert.ok(await item.isDisabled(), "all visitor fields locked");
    }
    assert.equal(await form.locator(".inquiry-submit").innerText(), "문의 보내기");
    assert.equal(await p.getByText("문의 양식 체험하기").count(), 0);
    return form.evaluate((node) =>
      [...node.querySelectorAll("label,textarea,select,button")].map((el) => el.textContent),
    );
  }
  p.on("pageerror", (err) => errors.push(err.name));
  p.on("request", (req) => {
    if (req.url().startsWith(base + "/api/public/inquiries/")) requests.push(req.method());
  });
  try {
    const site = await begin(p, { kind: "example", slug: width % 3 === 0 ? "cafe" : "chef" }, user);
    stage = "edit";
    await go(p, "contact", false);
    await settings.waitFor();
    const layout = await readOnlyLayout();
    await settings.scrollIntoViewIfNeeded();
    await assertLayout(p, "contact editor");
    const target = form.locator("textarea");
    await target.scrollIntoViewIfNeeded();
    if ([320, 390, 1440].includes(width)) await capture(p, "inquiry-settings-" + width);
    stage = "attempt input";
    for (const element of [target, form.locator("input[type=checkbox]"), form.locator(".inquiry-submit")]) {
      await element.scrollIntoViewIfNeeded();
      const b = await element.boundingBox();
      assert.ok(b && b.width && b.height);
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      if (width <= 768) await p.touchscreen.tap(x, y);
      else await p.mouse.click(x, y);
      assert.equal(await form.locator(":focus").count(), 0);
      if (element === target) await p.keyboard.insertText("편집에서는 입력 불가");
      assert.equal(await target.inputValue(), "");
      assert.equal(await form.locator("input[type=checkbox]").isChecked(), false);
      assert.equal(await canvas.locator(".inquiry-received,.inquiry-demo-notice").count(), 0);
      assert.deepEqual(requests, []);
    }
    await go(p, "contact", false);
    stage = "copy";
    await tap(canvas.locator('[data-path="headings.inquiryTitle"]'));
    const title = "남겨주신 문의에 답변드려요";
    const input = p.locator('[data-field="headings.inquiryTitle"]:focus');
    await input.waitFor();
    await input.fill(title);
    await input.press("Enter");
    await canvas.getByText(title, { exact: true }).first().waitFor();
    stage = "setting";
    await go(p, "contact", false);
    await tap(settings.getByRole("button", { name: "문의 접수 설정" }));
    const toggle = p.locator('.sidebar-body [data-field="inquiryEnabled"]');
    await p.locator('.sidebar-body [data-field="inquiryEnabled"]:focus').waitFor();
    assert.ok(await toggle.isChecked());
    await tap(toggle);
    await settings.waitFor({ state: "detached" });
    assert.equal(await form.count(), 0);
    await tap(toggle);
    await settings.waitFor();
    assert.deepEqual(await readOnlyLayout(), layout);
    const record = await saved(p, site.ownerId, "contact");
    assert.equal(record.draft.headings.inquiryTitle, title);
    assert.notEqual(record.draft.inquiryEnabled, false);
    assert.equal(record.draft.phone, site.draft.phone);
    stage = "preview";
    await p.reload();
    await step(p, "contact");
    await settings.waitFor();
    await p.locator(".work-bar .button").click();
    await p.locator(".studio[data-full-preview]").waitFor();
    assert.deepEqual(await readOnlyLayout(), layout);
    assert.equal(await settings.count(), 0);
    assert.equal((await db.doc("inboxes/" + site.ownerId).get()).exists, false);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log(
      "PASS inquiry",
      width,
      "all fields visible, entry and send blocked, copy, toggle, reload, matching preview",
    );
  } catch (e) {
    console.error("FAIL inquiry", width, stage, e.message.slice(0, 330), errors);
    await capture(p, "inquiry-failure-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
