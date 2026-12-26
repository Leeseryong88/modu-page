import { browser, pageFor, login, screen, engine } from "./session.mjs";
import { button, record, pageReady } from "./actions.mjs";
import assert from "node:assert/strict";
const p = await pageFor(320, 568);
const name = "작은 가게";
const id = "start-text-" + Date.now().toString(36);
const total = [];
try {
  p.on("request", (r) => {
    if (r.url().endsWith("/api/media/upload")) total.push(true);
  });
  await p.goto("/");
  await p.locator(".mp-intro .mp-cta").click();
  const dialog = p.locator(".quick-dialog");
  await dialog.locator("label input").first().fill(name);
  await dialog.locator("input[type=file]").setInputFiles(["public/images/examples/florist.webp"]);
  await dialog.locator(".start-thumbs>div").waitFor();
  // Isolate storage exhaustion to the temporary preview in this browser.
  await p.evaluate(() => {
    const write = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.transaction.db.name === "modu-quick-preview")
        throw new DOMException("Emulated storage limit", "QuotaExceededError");
      return write.apply(this, args);
    };
  });
  await dialog.locator("[type=submit]").click();
  const again = button(p, "사진은 나중에 넣고 글만 이어가기");
  await again.waitFor();
  const b = await again.boundingBox();
  assert(b.y >= 0 && b.y + b.height <= 568);
  assert.equal(await dialog.locator("label input").first().inputValue(), name);
  assert.equal(await dialog.locator(".start-thumbs>div").count(), 1);
  if (engine === "msedge") await screen(p, "guided-320-recover");
  await again.click();
  await p.locator(".google-auth-button").waitFor();
  await login(p, null, id);
  await pageReady(p);
  assert.equal(await p.locator(".pc-live .pc-name").textContent(), name);
  assert(!(await p.locator(".pc-live .pc-image").getAttribute("src")).startsWith("blob:"));
  assert.deepEqual(total, []);
  await record("photo-recovery-" + engine, {
    checks: [
      "기기 저장 공간 부족을 모의한 320px 화면에서 다시 시도와 글만 이어가기 제공",
      "선택한 경우에만 사진 없이 이름을 유지해 로그인, 업로드 없음",
    ],
  });
} catch (e) {
  await screen(p, "_recovery-" + engine);
  throw e;
} finally {
  await browser.close();
}
