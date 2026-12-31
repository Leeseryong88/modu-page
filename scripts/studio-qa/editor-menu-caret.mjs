import assert from "node:assert/strict";
import { authenticate, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { openMap, saved } from "./editor-actions.mjs";

async function check(width) {
  const user = identity();
  const context = await contextAt([width, 900]);
  const p = await context.newPage();
  p.setDefaultTimeout(18000);
  try {
    await p.goto("/login?next=%2Fdashboard%2Feditor");
    await authenticate(p, user);
    await p.locator(".ts-grid button").first().click();
    const started = p.waitForResponse((r) => r.url().endsWith("/api/site/start"));
    await p.getByRole("button", { name: "이 예시로 편집하기" }).click();
    const site = await (await started).json();
    await p.locator('.studio[data-slide="hero"]').waitFor();
    await (await openMap(p)).locator('[data-step="menu"]').click();
    const input = p.locator(".gm-labels input").first();
    await input.fill("우리공간");
    await input.press("Enter");
    await p.evaluate(() => document.fonts.ready);
    const box = await input.boundingBox();
    const position = { x: box.width / 2, y: box.height / 2 };
    if (width < 600) {
      await input.tap({ position });
      await input.tap({ position });
    } else {
      await input.dblclick({ position });
    }
    assert.deepEqual(
      await input.evaluate((el) => [document.activeElement === el, el.selectionStart, el.selectionEnd]),
      [true, 2, 2],
    );
    await p.keyboard.insertText("의 ");
    assert.equal(await input.inputValue(), "우리의 공간");
    await input.press("Enter");
    const id = (await input.getAttribute("data-field")).slice("menu.".length);
    const header = p.locator('.work-canvas nav [data-menu="' + id + '"]');
    assert.equal(await header.textContent(), "우리의 공간");
    assert.equal((await saved(p, site.ownerId, "menu")).draft.navigation.names[id], "우리의 공간");
    await p.reload();
    await input.waitFor();
    assert.equal(await input.inputValue(), "우리의 공간");
    await input.click({ position: { x: 2, y: box.height / 2 } });
    assert.equal(await input.evaluate((el) => el.selectionStart), 0);
    await input.fill("");
    assert.equal(await input.inputValue(), "");
    await p.keyboard.insertText("다시 입력");
    assert.equal(await header.textContent(), "다시 입력");
    if (width >= 1024) {
      await p.locator(".gm-label button").first().dblclick();
      await p.locator('.strip-editor [data-menu-input="' + id + '"]:focus').waitFor();
    }
    console.log("PASS menu caret", width);
  } finally {
    await context.close();
    await cleanup(user);
  }
}

try {
  for (const width of [1440, 390]) await check(width);
} finally {
  await closeQA();
}
