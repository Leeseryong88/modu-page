import { browser, login, pageFor, screen, errors } from "./session.mjs";
import { record } from "./actions.mjs";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const p = await pageFor();
const before = process.env.PORT === "3471";
const id = process.env.LEGACY ?? "modu-legacy";
const info =
  process.env.MODU_UX_QA === "1" ? ".local/modu-qa/legacy-ux-copy.json" : ".local/modu-qa/legacy-copy.json";
try {
  const responses = [];
  p.on("response", (r) => {
    if (r.ok() && ["/api/site", "/api/site/publish"].includes(new URL(r.url()).pathname))
      responses.push(r.json());
  });
  await login(p, "/dashboard/editor", id);
  if (before) {
    await p.locator(".start-looks button").nth(1).click();
    await p.locator(".starter-preview-action button").click();
    await p.locator(".pc-live.pc-ocean").waitFor();
    await p.getByRole("button", { name: "공개하기", exact: true }).click();
    await p.locator("#field-slug").fill(id);
    await p.getByRole("button", { name: "홈페이지 공개", exact: true }).click();
    await p.locator(".publication-result").waitFor();
    await writeFile(info, JSON.stringify((await responses.at(-1)).published));
  } else {
    await p.locator(".studio").waitFor();
    const old = JSON.parse(await readFile(info, "utf8"));
    assert.deepEqual((await responses[0]).published, old);
    assert.equal(old.navigation.mode, "tabs");
    const changed = old.tagline + " · 2027";
    await p.locator(".work-canvas .pc-tagline").click();
    const done = p.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith("/api/site"));
    await p.locator("[data-field=tagline]").fill(changed);
    const result = await (await done).json();
    assert.deepEqual(result.published, old);
    assert.deepEqual(result.draft, { ...old, tagline: changed });
    await p.reload();
    await p.locator(".studio").waitFor();
    await p.locator(".work-canvas .pc-tagline").click();
    assert.equal(await p.locator("[data-field=tagline]").inputValue(), changed);
    await screen(p, "legacy-editor");
    const saved = p.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith("/api/site"));
    await p.locator("[data-field=tagline]").fill(old.tagline);
    const reverted = await (await saved).json();
    await p.waitForFunction(() => document.querySelector(".studio-save")?.innerText.includes("저장 완료"));
    assert.deepEqual(reverted.draft, old);
    assert.deepEqual(reverted.published, old);
    const savedAgain = p.waitForResponse(
      (r) => r.request().method() === "GET" && r.url().endsWith("/api/site"),
    );
    await p.reload();
    await p.locator(".studio").waitFor();
    const confirmed = await (await savedAgain).json();
    assert.deepEqual(confirmed.draft, old);
    assert.deepEqual(confirmed.published, old);
  }
  const v = await pageFor();
  await v.goto("/" + id);
  await v.locator(".pc-image").evaluate((i) => i.decode());
  assert.equal(await v.locator(".fo-page").getAttribute("data-tabs"), "true");
  await screen(v, before ? "legacy-before" : "legacy-after");
  const link = v.locator('.fo-header nav a[href="#projects"]');
  await link.click();
  await v.locator("#projects").waitFor();
  await v.waitForTimeout(500);
  assert.match(v.url(), /#projects$/);
  assert.equal(await v.locator(".fo-frame").count(), 3);
  const originalUrl = v.url();
  await v.goto("/" + id + "#schedule");
  await v.locator("#schedule").waitFor();
  await v.getByRole("button", { name: "달력", exact: true }).click();
  const nav = await v.locator(".fo-header nav").innerText();
  let tabsTracked = false;
  if (!before && process.env.MODU_UX_QA === "1") {
    await p.goto("/dashboard?view=stats");
    const control = p.locator(".visit-enable");
    await control.waitFor();
    assert.equal(await control.getAttribute("aria-pressed"), "false");
    try {
      await control.click();
      await p.locator(".visit-stats dl").waitFor();
      const fresh = await pageFor();
      const view = (part) =>
        fresh.waitForResponse(
          (r) =>
            r.url().endsWith("/api/public/views/" + id) && r.request().postDataJSON().parts.includes(part),
        );
      const first = view("hero");
      await fresh.goto("/" + id, { waitUntil: "domcontentloaded" });
      assert.equal((await first).status(), 204);
      const later = view("projects");
      await fresh.locator('.fo-header nav a[href="#projects"]').click();
      await fresh.locator("#projects").waitFor();
      assert.equal((await later).status(), 204);
      tabsTracked = true;
    } finally {
      if ((await control.getAttribute("aria-pressed")) === "true") await control.click();
      await p.locator('.visit-enable[aria-pressed="false"]').waitFor();
    }
    const saved = p.waitForResponse((r) => r.request().method() === "GET" && r.url().endsWith("/api/site"));
    await p.goto("/dashboard/editor");
    const after = await (await saved).json();
    const old = JSON.parse(await readFile(info, "utf8"));
    assert.deepEqual(after.draft, old);
    assert.deepEqual(after.published, old);
  }
  if (!before) {
    await record("scenario-f", {
      tabsTracked,
      savedDraftEqualsOriginal: true,
      publishedUnchanged: true,
      retainedAnchor: new URL(originalUrl).hash,
      tabbed: true,
      nav,
      calendar: true,
      errors,
    });
  }
} catch (e) {
  await screen(p, "_legacy-fail");
  throw e;
} finally {
  await browser.close();
}
