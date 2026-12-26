import { browser, pageFor, screen, errors } from "./session.mjs";
import { button, field, start, publish, record, stored } from "./actions.mjs";
import assert from "node:assert/strict";
const id = "save-" + Date.now().toString(36),
  checks = [];
const p = await pageFor(),
  v = await pageFor();
const set = (name) => field(p, "name").fill(name);
const state = (s) => p.locator(".studio-save").filter({ hasText: s }).waitFor();
const put = (r) => r.request().method() === "PUT" && r.url().endsWith("/api/site");
let stage = "",
  req = 0;
p.on("request", (r) => {
  if (r.method() === "PUT" && r.url().endsWith("/api/site")) req++;
});
try {
  await start(p, id, 4);
  await set("방문자 화면");
  await publish(p, id);
  stage = "직렬 저장";
  let release, started;
  const sent = new Promise((resolve) => (started = resolve));
  const gate = new Promise((resolve) => (release = resolve));
  await p.route("**/api/site", async (route) => {
    if (route.request().method() === "PUT") {
      started();
      await gate;
    }
    await route.continue();
  });
  const startCount = req;
  await set("첫 저장");
  await p.keyboard.press("Control+s");
  await sent;
  await set("두 번째 저장");
  await p.keyboard.press("Control+s");
  await p.waitForTimeout(1500);
  assert.equal(req - startCount, 1);
  const second = p.waitForResponse((r) => put(r) && r.request().postDataJSON().content.name === "두 번째 저장");
  release();
  assert.equal((await (await second).json()).draft.name, "두 번째 저장");
  await stored(p);
  assert.equal(req - startCount, 2);
  assert.equal(await field(p, "name").inputValue(), "두 번째 저장");
  await p.unroute("**/api/site");
  await v.goto("/" + id);
  assert.equal(await v.locator("h1").textContent(), "방문자 화면");
  checks.push("저장 요청 지연 중 추가 입력과 Ctrl+S 중복 차단, 응답 이후 두 번째 내용 저장·기존 공개본 보존");
  stage = "오프라인";
  let releaseFailed, disconnect;
  const failed = new Promise((resolve) => (disconnect = resolve));
  const hold = new Promise((resolve) => (releaseFailed = resolve));
  await p.route(
    "**/api/site",
    async (r) => {
      disconnect();
      await hold;
      await r.abort("internetdisconnected");
    },
    { times: 1 },
  );
  await set("네트워크 복구");
  await p.keyboard.press("Control+s");
  await failed;
  await p.context().setOffline(true);
  releaseFailed();
  await state("오프라인");
  await p.locator(".editor-errors").waitFor();
  await set("연결 후 다시 저장");
  await screen(p, "stress-offline");
  const connected = p.waitForResponse(put);
  await p.context().setOffline(false);
  assert.equal((await (await connected).json()).draft.name, "연결 후 다시 저장");
  await stored(p);
  checks.push("저장 중 단절, 오프라인 편집, 연결 복구 후 현재 내용 자동 저장");
  stage = "서버 실패";
  await p.route("**/api/site", (r) => r.fulfill({ status: 503, json: { error: "일시적인 저장 실패" } }), {
    times: 1,
  });
  await set("서버 재시도");
  await state("저장 실패");
  const ok = p.waitForResponse(put);
  await button(p, "다시 시도").click();
  assert.equal((await (await ok).json()).draft.name, "서버 재시도");
  await stored(p);
  checks.push("서버 503 수동 재시도");
  stage = "이탈과 복구";
  await p.locator(".cp-select select").selectOption("contact");
  await field(p, "phone").fill("010-4");
  await state("저장 실패");
  let unload = false;
  p.on("dialog", async (d) => {
    if (d.type() === "beforeunload") unload = true;
    await d.accept();
  });
  await p.reload();
  await p.locator(".recovery-dialog").waitFor();
  await screen(p, "stress-restore");
  await button(p, "이어서 편집하기").click();
  await p.locator(".cp-select select").selectOption("contact");
  assert.equal(await field(p, "phone").inputValue(), "010-4");
  await field(p, "phone").fill("010-0000-0000");
  await stored(p);
  assert(unload);
  checks.push("이탈 전 확인, 입력 중인 불완전한 연락처까지 탭에서 복구·수정·저장");
  stage = "충돌";
  const q = await p.context().newPage();
  await q.goto("/dashboard/editor");
  await q.locator(".studio").waitFor();
  await field(q, "name").fill("다른 창 최신 초안");
  await stored(q);
  await p.locator(".cp-select select").selectOption("hero");
  await set("현재 창 작성본");
  const collision = p.waitForResponse(put);
  await p.keyboard.press("Control+s");
  assert.equal((await collision).status(), 409);
  await button(p, "내 초안 내려받기").waitFor();
  await screen(p, "stress-conflict");
  const download = p.waitForEvent("download");
  await button(p, "내 초안 내려받기").click();
  const buffer = await (await download).createReadStream();
  let text = "";
  for await (const chunk of buffer) text += chunk.toString();
  assert.equal(JSON.parse(text).content.name, "현재 창 작성본");
  const reloading = p.waitForEvent("load");
  await button(p, "최신 초안 열기").click();
  await reloading;
  await p.locator(".studio").waitFor();
  assert.equal(await field(p, "name").inputValue(), "다른 창 최신 초안");
  await v.reload();
  assert.equal(await v.locator("h1").textContent(), "방문자 화면");
  checks.push("다른 탭 저장 이후 충돌 409, 현재 내용 JSON 보존, 최신 초안 재조회, 공개 페이지 불변");
  await record("scenario-d-save", { checks, errors });
} catch (e) {
  console.log("failed", stage, (await p.locator("body").innerText()).slice(0, 260));
  await screen(p, "_save-fail");
  throw e;
} finally {
  await browser.close();
}
