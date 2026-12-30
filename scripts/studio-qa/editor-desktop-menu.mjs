// The desktop header folds for many links or long labels. Explain it to the editor only.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import {
  assertLayout,
  capture,
  closeMap,
  go,
  labelTools,
  publish,
  rename,
  review,
  saved,
} from "./editor-actions.mjs";

async function check(size) {
  const [width] = size,
    user = identity();
  const ctx = await contextAt(size),
    p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  const bar = p.locator(".work-canvas .fo-header");
  const links = bar.locator("nav a[data-menu]");
  const notice = p.locator(".slide-menu-notice");
  const toggle = bar.locator(".fo-toggle");
  const device = (name) => p.getByRole("button", { name: name + " 화면", exact: true }).click();
  const ids = () => links.evaluateAll((list) => list.map((el) => el.dataset.menu));
  const chars = async () => (await links.allTextContents()).join("").length;
  const duplicate = async () => {
    const before = await links.count();
    const tools = await labelTools(p, "about");
    await tools.getByRole("button", { name: "복제" }).click();
    await p.locator(".work-canvas .fo-selected[data-part^=block-]").waitFor();
    await go(p, "menu");
    assert.equal(await links.count(), before + 1);
  };
  async function expanded() {
    await links.first().waitFor();
    assert.equal(await notice.count(), 0);
    assert.equal(await toggle.isVisible(), false);
    assert.equal(await bar.getAttribute("data-compact"), "false");
  }
  async function compact(text) {
    await notice.filter({ hasText: text }).waitFor();
    assert.equal(await notice.count(), 1);
    await toggle.waitFor();
    assert.equal(await links.first().isVisible(), false);
    await assertLayout(p, "menu");
  }
  let stage = "chef";
  try {
    const site = await begin(p, { kind: "example", slug: "chef" }, user);
    await go(p, "menu");
    await device("데스크톱");
    const initial = await ids();
    assert.ok(initial.length >= 4 && initial.length <= 8, initial.join(","));
    await expanded();
    stage = "long labels";
    for (const id of initial.slice(0, 3)) await rename(p, id, "서울에서만나는다이닝수업");
    assert.ok((await chars()) > 36);
    await compact("합쳐 " + (await chars()) + "자");
    for (const id of initial.slice(0, 3)) await rename(p, id, "소개");
    await expanded();
    stage = "too many links";
    while ((await links.count()) < 8) await duplicate();
    await expanded();
    await duplicate();
    await compact("9개");
    if (width === 1920) while ((await links.count()) < 12) await duplicate();
    const count = await links.count();
    await compact(count + "개");
    await saved(p, site.ownerId, "menu");
    await capture(p, "menu-note-" + width);
    stage = "edit link from folded nav";
    await toggle.click();
    await bar.locator("nav.fo-open").waitFor();
    await links.first().click();
    await p.locator('.strip-editor [data-menu-input="' + initial[0] + '"]').waitFor();
    await rename(p, initial[0], "저녁 코스");
    await compact(count + "개");
    stage = "device toggle";
    await device("모바일");
    await toggle.waitFor();
    assert.equal(await notice.count(), 0);
    await device("데스크톱");
    await compact(count + "개");
    stage = "hide links then show";
    const copies = (await ids()).filter((id) => id.startsWith("block-")).slice(0, count - 8);
    assert.equal(copies.length, count - 8);
    async function hide(id) {
      const editor = await labelTools(p, id);
      await editor.locator(".strip-visibility").click();
      await editor.locator(".strip-done").click();
      await closeMap(p);
    }
    for (const id of copies) await hide(id);
    await expanded();
    for (const id of copies) await hide(id);
    await compact(count + "개");
    stage = "preview";
    await p.locator(".work-bar .button").click();
    await p.locator(".studio[data-full-preview]").waitFor();
    assert.equal(await notice.count(), 0);
    await toggle.click();
    await links.first().waitFor();
    await p.locator(".work-bar .button").click();
    await compact(count + "개");
    stage = "visitor";
    await go(p, "review");
    await review(p);
    const { live } = await publish(p, site.ownerId);
    const visitor = await ctx.newPage();
    visitor.on("pageerror", (e) => errors.push(e.name));
    await visitor.goto("/" + live.slug);
    const header = visitor.locator(".fo-header");
    await header.locator(".fo-toggle").click();
    await header.locator(".fo-open a").first().waitFor();
    assert.equal(await header.locator("[data-menu]").count(), count);
    assert.equal(await visitor.locator(".slide-menu-notice").count(), 0);
    assert.equal(await header.locator("[data-menu]").first().textContent(), "저녁 코스");
    assert.deepEqual(errors, []);
    console.log(
      "PASS desktop menu",
      width,
      count,
      "links, long titles, name edit, hide/show, device, preview, visitor",
    );
  } catch (e) {
    console.error(
      "FAIL desktop menu",
      width,
      stage,
      e.message.slice(0, 340),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-4),
      errors,
    );
    await capture(p, "menu-fail-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes)
    if (size[0] >= 1024 && (!selected.length || selected.includes(size[0]))) await check(size);
} finally {
  await closeQA();
}
