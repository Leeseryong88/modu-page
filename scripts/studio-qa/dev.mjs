import assert from "node:assert/strict";
import { browser, pageFor } from "./session.mjs";
import { record, pageReady } from "./actions.mjs";

const p = await pageFor(390, 844);
try {
  const response = await p.goto("/modu-benchmark", { timeout: 120000 });
  assert.equal(response.status(), 200);
  await pageReady(p);
  assert.equal(await p.locator("script#modu-visitor").count(), 0);
  assert.equal(await p.locator("script#__NEXT_DATA__").count(), 1);
  assert.equal(await p.locator("h1").innerText(), "온유 키친");
  await p.locator(".fo-toggle").click();
  await p.locator('.fo-header nav a[href="#projects"]').click();
  await p.waitForURL("**/modu-benchmark#projects");
  await p.locator(".fo-frame").first().click();
  await p.locator(".lightbox img").evaluate((i) => i.decode());
  await p.keyboard.press("Escape");
  await p.locator(".lightbox").waitFor({ state: "detached" });
  await record("visitor-dev", {
    mode: "next dev",
    defaultRuntime: true,
    checks: ["개발 모드 기존 공개 문서와 제목", "모바일 메뉴, 갤러리 이동과 사진 확대·닫기"],
  });
} finally {
  await browser.close();
}
