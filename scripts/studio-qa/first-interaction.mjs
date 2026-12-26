import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { browser, engine, errors, out, pageFor } from "./session.mjs";

// Browser regression only. Simulated early activations are never used for
// performance metrics or as evidence of real assistive technology testing.
try {
  assert.equal(process.env.MODU_UX_QA, "1");
  const { id } = JSON.parse(await readFile(out + "/scenario-a.json", "utf8"));
  assert.match(id, /^[a-z0-9-]+$/);
  const rows = [];
  for (const input of ["click", "pointer", "key", "visibility", "fragment"]) {
    const p = await pageFor(390, 844);
    if (input !== "fragment") {
      await p.addInitScript((input) => {
        // Exercise a cold document even when a local browser paints unusually
        // early. The click must work at DOMContentLoaded, before the next frame.
        const entries = performance.getEntriesByName.bind(performance);
        Object.defineProperty(performance, "getEntriesByName", {
          value: (name, ...args) => name === "first-contentful-paint" ? [] : entries(name, ...args),
        });
        const frame = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (callback) => {
          window.requestAnimationFrame = frame;
          return setTimeout(() => frame(callback), 260);
        };
        document.addEventListener("DOMContentLoaded", () => {
          const toggle = document.querySelector(".fo-toggle");
          if (input === "pointer") toggle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
          if (input === "key") toggle.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          if (input === "visibility") document.dispatchEvent(new Event("visibilitychange"));
          toggle.click();
        }, { once: true });
      }, input);
    }
    const response = await p.goto("/" + id + (input === "fragment" ? "#contact" : ""));
    assert.equal(response.status(), 200);
    await p.locator(".fo-page[data-interactive]").waitFor();
    if (input === "fragment") {
      await p.waitForFunction(() => {
        const y = document.getElementById("contact").getBoundingClientRect().top;
        return y >= 0 && y < innerHeight;
      });
      await p.locator(".fo-toggle").tap();
    }
    await p.locator("nav.fo-open").waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
    await p.locator("nav.fo-open").waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    rows.push({ input, opened: true, closed: true });
    console.log(engine, input, "ok");
    await p.context().close();
  }
  await writeFile(out + "/early-" + engine + ".json", JSON.stringify({ engine, rows, errors }, null, 2) + "\n");
} finally {
  await browser.close();
}
