import { browser, pageFor, screen } from "./session.mjs";
import { field, record, start, stored } from "./actions.mjs";
import assert from "node:assert/strict";

// Chromium IME events, including an earlier autosave completing in mid-composition.
const p = await pageFor(390, 844);
const id = "typing-" + Date.now().toString(36);
let release;
try {
  await start(p, id, 4);
  const cdp = await p.context().newCDPSession(p);
  const ime = (text) =>
    cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  const control = field(p, "name");
  const events = [];
  let intercepted;
  const saving = new Promise((r) => (intercepted = r));
  const resumed = new Promise((r) => (release = r));
  await p.route("**/api/site", async (route) => {
    if (route.request().method() !== "PUT" || events.length) return route.continue();
    events.push("first");
    const response = await route.fetch();
    intercepted(response.status());
    await resumed;
    await route.fulfill({ response });
  });
  const title = p.locator(".pc-live .pc-name");
  await title.tap();
  await p.waitForFunction(() => document.activeElement?.dataset.field === "name");
  await control.fill("온 커피");
  await control.evaluate((input) => {
    input.setSelectionRange(1, 1);
    window.inputAtStart = input;
    window.compositions = [];
    for (const event of ["compositionstart", "compositionupdate", "compositionend"])
      input.addEventListener(event, (e) => window.compositions.push([e.type, e.data]));
  });
  await p.waitForFunction(() => document.querySelector(".studio-save")?.innerText.includes("저장 중"));
  assert.equal(await saving, 200);
  await ime("ㅇ");
  await ime("유");
  const state = async () =>
    await control.evaluate((input) => ({
      active: input === document.activeElement && input === window.inputAtStart,
      value: input.value,
      caret: [input.selectionStart, input.selectionEnd],
    }));
  const mid = await state();
  assert.deepEqual(mid, { active: true, value: "온유 커피", caret: [2, 2] });
  assert.equal(await title.locator("textarea").inputValue(), mid.value);
  const ack = p.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith("/api/site"));
  release();
  await ack;
  await p.waitForTimeout(200);
  assert.deepEqual(await state(), mid);
  await cdp.send("Input.insertText", { text: "유" });
  await p.keyboard.insertText("의");
  const final = await state();
  assert.deepEqual(final, { active: true, value: "온유의 커피", caret: [3, 3] });
  await stored(p);
  assert.deepEqual(await state(), final);
  assert.equal(await title.locator("textarea").inputValue(), final.value);
  const composition = await p.evaluate(() => window.compositions);
  assert.equal(composition[0][0], "compositionstart");
  assert.equal(composition.at(-1)[0], "compositionend");
  await p.reload();
  await title.waitFor();
  assert.equal(await title.textContent(), final.value);
  await record("typing", { method: "Chromium IME 모사", composition, mid, final, retainedAfterReload: true });
} catch (error) {
  release?.();
  console.error(
    "Input",
    await p
      .locator(".studio-save")
      .textContent()
      .catch(() => null),
  );
  await screen(p, "_typing-fail");
  throw error;
} finally {
  release?.();
  await browser.close();
}
