// Local demo tenant only. Use real text rectangles, including labels beside icons.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { browser, engine, errors, login, pageFor } from "./session.mjs";
import { button, pageReady } from "./actions.mjs";

const widths = [300, 320, 344, 360, 375, 390, 430];
const examples = ["chef", "diver", "director", "trainer", "cafe", "florist", "photographer", "interior"];
const p = await pageFor(320, 568);
const dir = ".local/modu-qa/buttons-" + engine;
await mkdir(dir, { recursive: true });
await p.emulateMedia({ reducedMotion: "reduce" });
let stage = "start";
let checked = 0;

async function resize(key, width, height = 690) {
  stage = key + " " + width;
  await p.setViewportSize({ width, height });
  await p.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function row(selector, { count, sameLine = true, minHeight = 44 } = {}) {
  const boxes = await p.locator(selector).evaluateAll(nodes => nodes.map(el => {
    const r = el.getBoundingClientRect();
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const lines = [];
    let node;
    while ((node = text.nextNode())) {
      if (!node.nodeValue.trim() || node.parentElement.closest("svg")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const part of range.getClientRects()) {
        if (part.width > 1) lines.push(part.top + part.height / 2);
      }
    }
    return {
      name: el.getAttribute("aria-label") || el.innerText,
      center: r.top + r.height / 2,
      height: r.height,
      left: r.left,
      right: r.right,
      extra: el.scrollWidth - el.clientWidth,
      wraps: lines.length > 1 && Math.max(...lines) - Math.min(...lines) > 8,
    };
  }).filter(box => box.height > 0));
  const message = stage + " " + selector + " " + JSON.stringify(boxes);
  assert(boxes.length && (count === undefined || boxes.length === count), message);
  for (const box of boxes) {
    assert(!box.wraps && box.extra <= 1 && box.height >= minHeight, message);
    assert(box.left >= -1 && box.right <= p.viewportSize().width + 1, message);
    if (sameLine) assert(Math.abs(box.center - boxes[0].center) <= 1, message);
    checked++;
  }
}

try {
  for (const slug of [...examples, "moving"]) {
    stage = slug;
    await p.goto("/examples/" + slug);
    const contact = slug === "moving";
    const selector = contact ? ".public-mobile-contact > .business-button" : ".pc-live .pc-more > a";
    await p.locator(selector).first().waitFor();
    for (const width of widths) {
      await resize(slug, width);
      await row(selector, { count: 2 });
      await row(".example-toolbar a, .example-toolbar button", { sameLine: width >= 320 });
    }
    // Custom labels may take multiple lines, but must never be clipped.
    if (!contact) {
      await resize(slug + " long labels", 300);
      const extra = await p.locator(".pc-live .pc-more").evaluate(group => {
        for (const link of group.children) link.firstChild.textContent = "매장에서 직접 만나서 이야기하고 예약하기";
        return [group, ...group.children].map(el => el.scrollWidth - el.clientWidth);
      });
      assert(extra.every(n => n <= 1), stage + " " + extra);
    }
  }

  await login(p, "/dashboard/editor", "narrow-" + Date.now().toString(36));
  await p.locator(".start-looks button").first().click();
  await pageReady(p);
  await resize("starter", 320, 568);
  await row(".starter-preview-action button");
  const clear = await p.locator(".pc-live .pc-more").evaluate(el =>
    el.getBoundingClientRect().bottom <= el.closest(".site-example-dialog-body").getBoundingClientRect().bottom + 1,
  );
  assert(clear, "The starter footer covers the chef actions");
  await p.locator(".starter-preview-action button").click();
  await p.locator(".work-canvas").waitFor();
  await pageReady(p);
  for (const width of widths) {
    await resize("editor", width);
    await row(".sidebar-tabs > button", { count: 5 });
    await row(".canvas-tools > button", { sameLine: false });
    await row(".pc-live .pc-more > button", { count: 2 });
  }
  await resize("tools", 320);
  const edit = button(p, "다이닝과 수업 편집");
  await edit.evaluate(el => el.closest("[data-part]").scrollIntoView({ block: "start", behavior: "instant" }));
  await edit.focus();
  await p.screenshot({ path: dir + "/section.jpg" });
  await edit.tap();
  await p.locator(".content-panel").waitFor();

  await p.goto("/dashboard");
  await p.locator(".dashboard-nav").waitFor();
  for (const width of widths) {
    await resize("dashboard", width);
    await row(".dashboard-nav > a", { count: 4 });
    await row(".account-menu button");
  }
  await p.goto("/dashboard/schedule");
  await p.locator(".plan-info a").first().waitFor();
  for (const width of widths) {
    await resize("schedule", width);
    await row(".plan-info a", { minHeight: 0 });
    await row(".plan-summary button");
  }
  assert.deepEqual(errors, []);
  console.log("checked", engine, checked, "controls at", widths.join(", "));
} catch (err) {
  console.error("Failure at", stage);
  await p.screenshot({ path: dir + "/error.jpg" });
  throw err;
} finally {
  await browser.close();
}
