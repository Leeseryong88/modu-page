import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { browser, pageFor, screen } from "./session.mjs";
import { action, start, field, publish, button, pageReady, record, stored, widths } from "./actions.mjs";

const p = await pageFor();
const id = "existing-" + Date.now().toString(36);
const path = "/dashboard/editor?example=florist&guided=1";
const data = async () => {
  // Observe the editor's normal signed-in load. The image session cookie
  // by itself is not the authentication method used by the owner API.
  const reading = p.waitForResponse((r) => r.url().endsWith("/api/site") && r.request().method() === "GET");
  await p.reload();
  const res = await reading;
  assert.equal(res.status(), 200);
  return res.json();
};
const saved = () => p.waitForResponse((r) => r.url().endsWith("/api/site") && r.request().method() === "PUT");
const undo = async () => {
  const result = saved();
  await button(p, "실행 취소").click();
  assert.equal((await result).status(), 200);
  await stored(p);
};
const checks = [];
const actions = p.locator(".starter-preview-action");
try {
  await start(p, id, 4);
  await action(p, "글과 사진");
  await field(p, "name").fill("윤슬 공방");
  await field(p, "region").fill("온라인");
  await stored(p);
  const original = await publish(p, id);
  const { draft, revision } = original;
  assert.equal(draft.layout.top, "press");
  await p.goto(path);
  await actions.waitFor();
  const positions = [];
  for (const width of widths) {
    const height = width === 320 ? 620 : width < 600 ? 812 : 900;
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(120);
    const layout = await actions.evaluate((container) => {
      const buttons = Array.from(container.querySelectorAll("button")).map((b) => b.getBoundingClientRect());
      return {
        width: innerWidth,
        outside: buttons.some(
          (b) => b.top < 0 || b.left < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.height < 40,
        ),
        extra: document.documentElement.scrollWidth - innerWidth,
      };
    });
    positions.push(layout);
    assert(!layout.outside && layout.extra <= 1, JSON.stringify(layout));
    if (width === 390) await screen(p, "existing-mobile");
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await screen(p, "existing-design");
  await button(actions, "내 내용으로 디자인 보기").click();
  await pageReady(p);
  assert.equal(await p.locator(".work-canvas .pc-name").textContent(), draft.name);
  assert.equal(await p.locator(".work-canvas .pc-bloom").count(), 1);
  const compare = p.locator(".compare-actions");
  await button(compare, "취소").click();
  assert.equal(await p.locator(".work-canvas .pc-press").count(), 1);
  assert.deepEqual(await data(), original);
  checks.push("여덟 너비에서 기존 사용자 선택 버튼 표시, 내 내용으로 디자인 비교·취소 시 서버와 사진 유지");
  await p.goto(path);
  await button(actions, "내 내용으로 디자인 보기").click();
  const write = saved();
  await button(compare, "블룸 적용").click();
  const changed = await (await write).json();
  assert.deepEqual(changed.draft.hero, draft.hero);
  assert.equal(changed.draft.name, draft.name);
  assert.deepEqual(changed.draft.projects, draft.projects);
  assert.deepEqual(changed.draft.navigation, draft.navigation);
  assert.equal(changed.draft.layout.top, "bloom");
  assert.deepEqual(changed.published, original.published);
  await undo();
  assert.deepEqual((await data()).draft, draft);
  checks.push("기존 초안에 디자인만 적용하고 실행 취소하면 모든 입력값과 순서가 일치");
  await p.goto(path);
  await button(actions, "예시로 다시 시작").click();
  const dialog = p.getByRole("dialog", { name: "이 예시로 초안을 교체할까요?" });
  await dialog.waitFor();
  // The second backdrop must be above the first dialog in pointer hit testing.
  assert(
    await p.evaluate(() => {
      const header = document.querySelector(".site-example-dialog-heading").getBoundingClientRect();
      return document.elementsFromPoint(header.left + 15, header.top + 20)[0].classList.contains("dialog-overlay");
    }),
  );
  await screen(p, "existing-replace");
  const downloading = p.waitForEvent("download");
  await button(dialog, "지금 저장된 초안 파일 내려받기").click();
  const file = await downloading;
  assert.equal(file.suggestedFilename(), "modu-draft.json");
  const backup = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.deepEqual(backup, { content: draft, slug: id });
  await button(dialog, "취소").click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await button(actions, "예시로 다시 시작").evaluate((b) => b === document.activeElement), true);
  assert.deepEqual((await data()).draft, draft);
  checks.push("예시 교체 직전 초안 내려받기와 취소, 파일 데이터 일치");
  await button(actions, "예시로 다시 시작").click();
  const replaced = p.waitForResponse((r) => r.url().endsWith("/api/site/start"));
  await button(dialog, "초안을 이 예시로 바꾸기").click();
  assert.equal((await replaced).status(), 200);
  await p.locator(".work-canvas .pc-bloom").waitFor();
  const next = await (await replaced).json();
  assert.notEqual(next.draft.name, draft.name);
  assert.deepEqual(next.published, original.published);
  await undo();
  const final = await data();
  assert.deepEqual(final.draft, draft);
  assert.deepEqual(final.published, original.published);
  assert.equal(final.slug, id);
  assert.equal(final.revision, revision + 4);
  checks.push("별도 확인한 예시 교체는 공개본과 주소 유지, 실행 취소로 이전 초안 전체 복구");
  // Load exactly the downloaded backup after a later change and a full reload.
  const writeAgain = saved();
  await p.locator(".work-canvas .pc-name").click();
  await field(p, "name").fill("내일 공방");
  const updated = await (await writeAgain).json();
  await stored(p);
  await p.reload();
  await pageReady(p);
  await p.setViewportSize({ width: 320, height: 630 });
  const openFiles = async () => {
    await action(p, "보관함");
    await button(p, "초안 파일 저장·불러오기").click();
    await p.locator(".draft-files").waitFor();
  };
  await openFiles();
  const fileDialog = p.locator(".draft-files");
  const chooseFile = async (buffer) =>
    fileDialog
      .locator('input[type="file"]')
      .setInputFiles({ name: "modu-draft.json", mimeType: "application/json", buffer });
  const confirm = button(fileDialog, "이 초안으로 복원");
  const bytes = await readFile(await file.path());
  const mutations = [];
  p.on("request", (req) => {
    if (req.url().endsWith("/api/site") && req.method() === "PUT") mutations.push(req.method());
  });
  await chooseFile(Buffer.from("invalid"));
  await fileDialog.getByText(/초안 형식/).waitFor();
  await chooseFile(Buffer.alloc(2 * 1024 * 1024 + 1));
  await fileDialog.getByText(/너무 커요/).waitFor();
  const missing = structuredClone(backup);
  missing.content.hero.id = crypto.randomUUID();
  await chooseFile(Buffer.from(JSON.stringify(missing)));
  await fileDialog.getByText(/보관함에 없는 사진/).waitFor();
  assert.equal(await confirm.count(), 0);
  await chooseFile(bytes);
  await confirm.waitFor();
  await fileDialog.locator("img").evaluate((i) => i.decode());
  assert.equal(await fileDialog.locator("strong").innerText(), draft.name);
  assert.equal(await fileDialog.evaluate((el) => el.scrollWidth - el.clientWidth), 0);
  assert(
    await fileDialog.locator(".dialog-actions button").evaluateAll(
      (elements) =>
        elements.length === 2 &&
        elements.every((el) => {
          const bounds = el.getBoundingClientRect();
          return el.scrollWidth <= el.clientWidth + 1 && bounds.bottom <= innerHeight - 10 && bounds.height >= 44;
        }),
    ),
  );
  await screen(p, "backup-mobile");
  await button(fileDialog, "취소").click();
  await fileDialog.waitFor({ state: "detached" });
  assert.deepEqual(mutations, []);
  assert.deepEqual(await data(), updated);
  checks.push("잘못된 파일·크기 초과·누락된 사진 거절, 320px에서 유효한 초안 확인 후 취소 시 서버 변경 없음");
  await p.setViewportSize({ width: 1440, height: 900 });
  await openFiles();
  await chooseFile(bytes);
  await confirm.waitFor();
  await screen(p, "backup-restore");
  const recovered = saved();
  await confirm.click();
  const value = await (await recovered).json();
  assert.deepEqual(value.draft, draft);
  assert.deepEqual(value.published, original.published);
  assert.equal(value.slug, id);
  await stored(p);
  await undo();
  const undone = await data();
  assert.deepEqual(undone.draft, updated.draft);
  assert.deepEqual(undone.published, original.published);
  checks.push("실제 내려받은 파일로 사진·문구·디자인 복원, 공개본·주소 유지 및 복원 실행 취소");
  await record("existing-draft", { checks, positions });
} catch (e) {
  await screen(p, "_existing-fail");
  throw e;
} finally {
  await browser.close();
}
