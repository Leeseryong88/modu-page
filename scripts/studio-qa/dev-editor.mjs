import { browser, pageFor } from "./session.mjs";
import { start, field, stored, record, pageReady } from "./actions.mjs";
import assert from "node:assert/strict";

const p = await pageFor(1440, 900);
p.setDefaultTimeout(120000);
const id = "dev-" + Date.now().toString(36);
try {
  await p.goto("/");
  await p.locator(".mp-intro").waitFor();
  await start(p, id, 4);
  const cover = p.locator(".work-canvas .pc-image");
  const src = await cover.getAttribute("src");
  assert.match(src, /^\/api\/media\//);
  await p.locator(".work-canvas .pc-name").click();
  await field(p, "name").fill("로컬 작업실");
  await stored(p);
  await p.reload();
  await pageReady(p);
  assert.equal(await cover.getAttribute("src"), src);
  assert.equal(await p.locator(".work-canvas .pc-name").innerText(), "로컬 작업실");
  await p.locator(".work-canvas .pc-name").click();
  assert.equal(await field(p, "name").inputValue(), "로컬 작업실");
  await record("editor-dev", {
    mode: "next dev",
    checks: [
      "개발 모드 첫 화면과 모의 로그인",
      "프레스 초안 생성",
      "자동 저장 후 다시 연 초안의 제목, 표지 사진과 미리보기",
    ],
  });
} finally {
  await browser.close();
}
