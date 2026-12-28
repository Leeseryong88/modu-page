import assert from "node:assert/strict";
import { screen, login, base, out, errors } from "./session.mjs";
import { writeFile } from "node:fs/promises";

export const widths = [320, 375, 390, 430, 768, 1024, 1440, 1920];
export const button = (root, name) => root.getByRole("button", { name, exact: true });
export const field = (p, name) => p.locator('[data-field="' + name + '"]');
export const action = (p, tab) => button(p.locator(".sidebar-tabs"), tab).click();
export const order = (p) =>
  p.locator(".work-canvas [data-part]").evaluateAll((xs) => xs.map((x) => x.dataset.part));
export const stored = (p) =>
  p.waitForFunction(() => document.querySelector(".studio-save")?.textContent.includes("저장 완료"));
export const pageReady = async (p) => {
  const photo = p.locator(".pc-live .pc-image").first();
  await photo.waitFor();
  await p.waitForFunction(() => {
    const img = document.querySelector(".pc-live .pc-image");
    return img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
  });
  await photo.evaluate((i) => i.decode());
  await p.evaluate(() => document.fonts.ready);
};
export async function start(p, id, i, shot, href = "/dashboard/editor") {
  await login(p, href, id);
  if (!href.includes("?")) {
    await p.locator(".start-looks").waitFor();
    if (shot) await screen(p, shot);
    await p.locator(".start-looks button").nth(i).click();
  }
  await pageReady(p);
  await p.locator(".starter-preview-action button").click();
  await p.locator(".work-canvas").waitFor({ timeout: 45000 });
  await pageReady(p);
  assert.equal(await p.locator(".fo-page").getAttribute("data-tabs"), "false");
}
export async function publish(p, id, shot, checkResult, expectedUrl = base + "/" + id) {
  await p.locator(".studio-publish").click();
  const dialog = p.locator(".publish-dialog");
  await dialog.waitFor();
  assert.doesNotMatch(await dialog.textContent(), /한 번 더 다듬기|방문자 화면 전체 확인/);
  if (!(await dialog.locator("#field-slug").isDisabled())) await dialog.locator("#field-slug").fill(id);
  if (expectedUrl !== base + "/" + id) {
    assert.equal(await dialog.locator(".slug-preview").textContent(), expectedUrl);
    assert.equal(await dialog.locator(".slug-suffix").textContent(), ".ismypage.com");
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    if (shot) await screen(p, shot + "-address");
  }
  const check = dialog.locator(".review-sample input");
  if (await check.count()) {
    assert.ok(await dialog.locator("button.full-width").isDisabled());
    await check.check();
  }
  await dialog.locator(".mp-publish strong").waitFor();
  for(const consent of await dialog.locator(".mp-publish input").all())await consent.check();
  const trial=dialog.locator(".mp-publish input");
  if(await trial.count())await trial.last().check();
  if(await dialog.locator(".content-check input").count())await dialog.locator(".content-check input").check();
  if (shot) await screen(p, shot);
  const result = p.waitForResponse((r) => r.url().endsWith("/api/site/publish"));
  await dialog.locator("button.full-width").click();
  await p.locator(".publication-result .site-qr img").waitFor();
  const res = await result;
  assert.equal(res.status(), 200);
  const site = await res.json();
  assert.equal(site.slug, id);
  assert.equal(site.status, "published");
  assert.equal(await p.locator(".publication-result footer a").getAttribute("href"), expectedUrl);
  if (checkResult) await checkResult(p.locator(".publication-result"));
  if (shot) {
    await screen(p, shot + "-result");
    const download = p.waitForEvent("download");
    await button(p, "QR 코드 저장").click();
    assert.equal((await download).suggestedFilename(), id + "-qr.png");
    await p.context().grantPermissions(["clipboard-write", "clipboard-read"], { origin: new URL(p.url()).origin });
    await button(p, "주소 복사").click();
    await p.locator(".publication-link [data-copied=true]").waitFor();
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), expectedUrl);
  }
  await button(p, "계속 편집하기").click();
  return site;
}
export async function chooseDesign(p, i) {
  if (!(await p.locator(".look-card").first().isVisible())) await action(p, "디자인");
  await p.locator(".look-card").nth(i).click();
  await p.locator(".compare-actions button").last().click();
}
export function record(name, result, strict = true) {
  const report = { ...result, consoleErrors: errors };
  if (strict) assert.deepEqual(errors, []);
  console.log(name, JSON.stringify(report).slice(0, 650));
  return writeFile(out + "/" + name + ".json", JSON.stringify(report, null, 2));
}
export async function waitVisiblePhotos(p) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() =>
    Array.from(document.images).every((img) => {
      const r = img.getBoundingClientRect();
      const visible =
        r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0;
      return !visible || (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
    }),
  );
}
export async function overlook(p) {
  return p.evaluate(() => {
    const overflow = [];
    for (const el of document.querySelectorAll(
      "h1,h2,h3,p,label,button,a,.fo-block,.fo-header nav,.pc-name,.pc-copy,.pc-tagline,.pc-role,.pc-more,.struct-row,.studio,.content-panel,.sidebar-body",
    )) {
      if (
        el.getBoundingClientRect().width < 10 ||
        el.matches(".sr-only,.fo-brand,.studio-filename *") ||
        el.closest("[hidden]")
      )
        continue;
      if (el.scrollWidth > el.clientWidth + 3 && el.clientWidth)
        overflow.push([
          el.className || el.tagName,
          el.scrollWidth - el.clientWidth,
          (el.innerText || "").slice(0, 10),
        ]);
    }
    return {
      width: innerWidth,
      extra: document.documentElement.scrollWidth - innerWidth,
      overflow: overflow.slice(0, 10),
      height: document.body.scrollHeight,
    };
  });
}
export async function checkNav(p) {
  const toggle = p.locator(".fo-toggle"),
    mobile = await toggle.isVisible();
  if (mobile) await toggle.click();
  const link = p.locator(".fo-header nav a").first();
  const href = await link.getAttribute("href");
  await link.click();
  const jump = p.locator(href);
  await jump.waitFor();
  await p.waitForFunction((h) => document.activeElement?.id === h.substring(1), href);
  await p.waitForFunction(
    (h) =>
      document.querySelector(h).getBoundingClientRect().top <=
      document.querySelector(".fo-header").getBoundingClientRect().bottom + 4,
    href,
  );
  await p.waitForTimeout(120);
  assert.equal(await link.getAttribute("aria-current"), "location");
  if (mobile) assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  return { mobile, href, top: Math.round((await jump.boundingBox()).y) };
}
