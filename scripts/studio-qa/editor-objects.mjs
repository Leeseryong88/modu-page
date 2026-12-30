// A covered element must still be editable by phone or keyboard. Clipboard
// input here is generated in the disposable Chromium session only.
import assert from "node:assert/strict";
import { accessibilityIssues } from "./editor-axe.mjs";
import { readFile } from "node:fs/promises";
import { begin, cleanup, closeQA, contextAt, identity, photos, sizes } from "./editor-fixtures.mjs";
import { capture, exampleDetails, go, saved, assertLayout, step } from "./editor-actions.mjs";

async function verify(size) {
  const [width] = size;
  const ctx = await contextAt(size),
    p = await ctx.newPage(),
    user = identity();
  const mobile = width <= 900;
  const canvas = p.locator(".work-canvas");
  const ribbon = p.locator(".insert-ribbon");
  const tool = (name) => ribbon.getByRole("button", { name, exact: true });
  const props = p.locator(".object-tools");
  const frame = canvas.locator(".free-frame[data-active=true]");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  const copy = "보이지 않던 제목";
  let stage = "entry";
  try {
    const site = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = site.ownerId;
    await go(p, "hero", false);
    await tool("글상자").click();
    const input = frame.locator("textarea");
    await input.fill(copy);
    await input.press("Control+Enter");
    const first = (await saved(p, uid)).draft.objects[0];
    stage = "overlap";
    if (mobile) {
      await tool("복제").click();
    } else {
      await frame.press("Control+c");
      await p.keyboard.press("Control+v");
    }
    await canvas.locator(".free-frame").nth(1).waitFor();
    const after = (await saved(p, uid)).draft.objects;
    assert.equal(after.length, 2);
    assert.notEqual(after[0].id, after[1].id);
    assert.equal(after[1].text, copy);
    assert.deepEqual(after[0], first);
    await tool("완료").click();
    const list = ribbon.locator(".pick-objects");
    await list.click();
    const dialog = p.locator(".placed-objects");
    const entries = dialog.locator("[data-pick-object]");
    assert.deepEqual(await entries.evaluateAll((nodes) => nodes.map((b) => b.dataset.pickObject)), [
      after[1].id,
      first.id,
    ]);
    await assertLayout(p, "covered item chooser");
    assert.deepEqual(await accessibilityIssues(p), [], "object picker accessibility");
    if (width === 320 || width === 1440) await capture(p, "objects-" + width);
    await entries.last().click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(await frame.getAttribute("data-object"), first.id);
    await props.getByLabel("글상자 문구").fill("다시 고친 제목");
    stage = "text and fill palettes";
    assert.equal(await props.locator("input[type=color]").count(), 0);
    const choose = async (which, name, screen = false) => {
      const toggle = props.getByRole("button", { name: new RegExp("^" + which + " 선택") });
      await toggle.click();
      const palette = props.getByRole("group", { name: which + " 목록" });
      await palette.waitFor();
      assert.equal(await palette.locator(".box-color-list button").count(), 20);
      assert.ok(await palette.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      if (screen) {
        await assertLayout(p, stage);
        if (width === 1440 || width === 320) {
          const problems = await accessibilityIssues(p);
          if (problems.length) console.error("palette issues", JSON.stringify(problems).slice(0, 1800));
          assert.deepEqual(problems, [], "palette accessibility");
        }
        await capture(p, "palette-" + width);
      }
      const choice = palette.getByRole("button", { name, exact: true });
      if (width <= 768) await choice.tap();
      else await choice.click();
      await palette.waitFor({ state: "detached" });
      assert.ok((await toggle.getAttribute("aria-label")).includes(name.split(" ")[0]));
    };
    await choose("글자색", "남색");
    await choose("배경색", "투명 배경");
    await choose("배경색", "크림", true);
    const face = frame.locator(".layer-copy");
    assert.deepEqual(await face.evaluate((el) => [el.style.color, el.style.backgroundColor]), [
      "rgb(23, 58, 112)",
      "rgb(255, 241, 199)",
    ]);
    await props.getByRole("button", { name: "맨 앞" }).click();
    const reordered = (await saved(p, uid)).draft.objects;
    assert.deepEqual(reordered[0], after[1]);
    assert.equal(reordered[1].text, "다시 고친 제목");
    assert.equal(reordered[1].color, "#173a70");
    assert.equal(reordered[1].fill, "#fff1c7");
    stage = "move to another section";
    await props.locator("summary").click();
    await props.getByLabel("놓을 영역").selectOption("about");
    await canvas.locator("[data-part=about] .free-frame[data-active=true]").waitFor();
    const moved = await saved(p, uid, "about");
    assert.deepEqual(moved.draft.objects, [after[1], { ...reordered[1], part: "about" }]);
    await tool("완료").click();
    await step(p, "about");
    stage = "edit only the moved object from its new slide";
    const overlay = canvas.locator("[data-part=about] .free-frame");
    assert.equal(await canvas.locator(".free-frame").count(), 1);
    await overlay.scrollIntoViewIfNeeded();
    if (mobile) await overlay.tap();
    else await overlay.click();
    const inline = overlay.locator("textarea");
    assert.equal(await inline.inputValue(), "다시 고친 제목");
    await inline.press("Control+Enter");
    await tool("글자 서식").click();
    await props.waitFor();
    assert.equal(await frame.getAttribute("data-object"), first.id);
    const body = props.getByLabel("글상자 문구");
    assert.equal(await body.inputValue(), "다시 고친 제목");
    stage = "identify a demo contact inside a placement";
    await body.fill("문의 방법\n전화 010 0000 0000");
    await go(p, "review");
    const contacts = await exampleDetails(p);
    const problem = contacts.locator(".gs-item button").filter({ hasText: "자유편집 글상자" });
    await problem.waitFor();
    assert.equal(await p.locator(".gs-bottom .gs-next").isDisabled(), true);
    await problem.click();
    await p.locator('.sample-window[data-located="field"] .sample-marker').waitFor();
    await p.getByRole("button", { name: "이 항목 수정하기" }).click();
    await props.waitFor();
    assert.equal(await frame.getAttribute("data-object"), first.id);
    await body.fill("다시 고친 제목");
    await tool("완료").click();
    if (!mobile) {
      stage = "paste text, ignore foreign IDs, paste picture";
      // Supply test text, never read the user's system clipboard.
      const paste = async (text, file) =>
        canvas.evaluate(
          (el, { text, file }) => {
            const transfer = new DataTransfer();
            if (file) {
              const bytes = Uint8Array.from(atob(file), (c) => c.charCodeAt(0));
              transfer.items.add(new File([bytes], "clipboard.webp", { type: "image/webp" }));
            } else {
              transfer.setData("application/x-modu-placement", "different-tab");
              if (text) transfer.setData("text/plain", text);
            }
            el.dispatchEvent(
              new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }),
            );
          },
          { text, file },
        );
      await paste(null, null);
      assert.equal(await canvas.locator(".free-frame").count(), 1);
      await paste("오늘은 여섯 시에 문을 닫습니다", null);
      await canvas.locator(".free-frame").nth(1).waitFor();
      assert.equal((await saved(p, uid)).draft.objects[2].text, "오늘은 여섯 시에 문을 닫습니다");
      await tool("완료").click();
      await paste(null, (await readFile(photos[3])).toString("base64"));
      await canvas.locator(".free-frame").nth(2).waitFor();
      const picture = (await saved(p, uid)).draft.objects[3];
      assert.equal(picture.type, "image");
      stage = "copy a picture across sections";
      await frame.press("Control+c");
      const destination = picture.part === "hero" ? "about" : "hero";
      await p.locator('.gs-rail [data-step="' + destination + '"]').click();
      await canvas.locator('[data-part="' + destination + '"].fo-selected').waitFor();
      await canvas.focus();
      await p.keyboard.press("Control+v");
      await canvas.locator(".free-frame").nth(1).waitFor();
      const copied = (await saved(p, uid)).draft.objects;
      assert.notEqual(copied[4].id, picture.id);
      assert.deepEqual(copied[3], picture);
      assert.deepEqual(copied[4], { ...picture, id: copied[4].id, part: destination });
      await tool("완료").click();
    }
    stage = "restore";
    const current = await saved(p, uid);
    assert.deepEqual(current.draft.projects, site.draft.projects);
    assert.deepEqual(current.draft.hero, site.draft.hero);
    await p.reload();
    await ribbon.waitFor();
    const restored = await saved(p, uid);
    assert.deepEqual(restored.draft, current.draft);
    assert.equal(
      await canvas.locator(".free-frame").count(),
      restored.draft.objects.filter((item) => item.part === restored.guide.current).length,
    );
    await assertLayout(p, "object picker reload");
    assert.deepEqual(errors, []);
    console.log("PASS layers", width, mobile ? "touch" : "clipboard");
  } catch (e) {
    console.error(
      "FAIL layers",
      width,
      stage,
      e.message.slice(0, 185),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
      errors,
    );
    await capture(p, "objects-fail-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await verify(size);
} finally {
  await closeQA();
}
