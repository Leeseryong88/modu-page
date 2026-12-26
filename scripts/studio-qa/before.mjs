import { browser, pageFor, screen, login } from "./session.mjs";
const p = await pageFor();
try {
  await login(p, "/dashboard/editor", "before-" + Date.now());
  await p.locator(".start-looks").waitFor();
  await screen(p, "before-start");
  await p.locator(".start-looks button").first().click();
  await p.locator(".starter-preview-action button").click();
  await p.locator(".work-canvas .pc-name").waitFor({ timeout: 30000 });
  await screen(p, "before-editor");
  await p.locator('[data-field="name"]').fill("온유 키친");
  await p.locator(".sidebar-tabs button").nth(2).click();
  await screen(p, "before-menu");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".work-canvas .pc-name").click();
  await screen(p, "before-mobile");
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.getByRole("button", { name: "공개하기", exact: true }).click();
  await p.locator("#field-slug").fill("modu-benchmark");
  await screen(p, "before-publish");
  const response = p.waitForResponse((r) => r.url().endsWith("/api/site/publish"));
  await p.getByRole("button", { name: "홈페이지 공개", exact: true }).click();
  const r = await response;
  console.log("published", r.status());
  if (r.ok) {
    const visitor = await pageFor();
    await visitor.goto("/modu-benchmark");
    await screen(visitor, "before-public");
    await visitor.setViewportSize({ width: 390, height: 844 });
    await screen(visitor, "before-public-mobile");
    console.log(await visitor.locator("h1").innerText());
  }
} catch (e) {
  console.log(p.url(), (await p.locator("body").innerText()).slice(0, 560));
  await screen(p, "_fail");
  throw e;
} finally {
  await browser.close();
}
