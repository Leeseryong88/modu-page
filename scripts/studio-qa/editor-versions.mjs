import assert from "node:assert/strict";
import { dashboardChecks } from "./editor-dashboard-cases.mjs";
import { field, go, saved, step } from "./editor-actions.mjs";
import { base } from "./editor-fixtures.mjs";

await dashboardChecks("versions", async ({ p, tap, button, site, width, current, ref, at, shoot }) => {
  await go(p, "menu");
  await saved(p, site.ownerId, "menu");
  assert.equal(
    await p.locator(".studio-share,.draft-files-trigger,.draft-files,.publish-sharing,.work-sharing").count(),
    0,
  );
  assert.equal(
    await p.getByRole("button", { name: /홈페이지 설정|초안 파일|사진 자동 배치|디자인 다듬기/ }).count(),
    0,
  );
  const checkpoint = button("현재 상태 저장하기");
  const manage = button("이전 버전 관리");
  const initial = "오늘의 작은 커피 가게";
  const later = "숲속의 카페";
  const confirm = p.locator(".version-dialog");
  const rows = confirm.locator(".version-list button");
  const keep = async () => {
    const [res] = await Promise.all([
      p.waitForResponse((r) => r.request().method() === "POST" && r.url() === base + "/api/site/versions"),
      tap(checkpoint),
    ]);
    assert.equal(res.status(), 200);
    await p.locator(".checkpoint-notice").waitFor();
    return res.json();
  };
  at("save current while editing");
  const race = width === 390 || width === 1440;
  let release;
  let pending;
  if (race) {
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const started = new Promise((resolve) => {
      pending = async (route) => {
        if (route.request().method() !== "PUT") return route.continue();
        resolve();
        await gate;
        await route.continue();
      };
    });
    await p.route("**/api/site", pending);
    await field(p, "name", "임시 커피 가게");
    await Promise.race([
      started,
      p.waitForTimeout(5500).then(() => {
        throw Error("autosave did not start");
      }),
    ]);
  }
  await field(p, "name", initial);
  const saving = keep();
  if (race) {
    await p.locator(".studio-checkpoint[aria-busy=true]").waitFor();
    release();
  }
  const first = await saving;
  if (race) await p.unroute("**/api/site", pending);
  assert.equal(first.versions.length, 1);
  assert.equal(first.versions[0].reason, "manual");
  assert.equal(first.draft.name, initial);
  assert.deepEqual(first.draft.projects, site.draft.projects);
  assert.equal(first.draft.hero.id, site.draft.hero.id);
  const record = ref.collection("versions").doc(first.versions[0].id);
  assert.deepEqual((await record.get()).data().draft, first.draft);
  await shoot("checkpoint");
  const again = await keep();
  assert.deepEqual(again.versions, first.versions);
  at("keep two and manage");
  await field(p, "name", later);
  const inline = width === 430 || width === 1024;
  if (inline) {
    await go(p, "hero", false);
    await tap(p.locator('.work-canvas [data-path="heroTitle"]').first());
    await p.locator(".work-canvas .canvas-writing textarea").fill("저장하기 직전의 마지막 한 줄");
  }
  const second = await keep();
  if (inline) assert.equal(second.draft.heroTitle, "저장하기 직전의 마지막 한 줄");
  assert.equal(second.versions.length, 2);
  await p.goto("/dashboard");
  await tap(manage);
  await rows.nth(1).waitFor();
  assert.equal(await rows.count(), 2);
  assert.ok((await rows.first().textContent()).includes(later));
  await shoot("list", true);
  await tap(rows.nth(1));
  await confirm.locator(".version-canvas .business-site").waitFor();
  assert.equal(await confirm.getByRole("heading", { name: initial, exact: true }).first().isVisible(), true);
  await shoot("preview");
  at("restore and cancel");
  await tap(button("이 버전으로 초안 복원", confirm));
  await tap(button("취소", confirm));
  assert.equal((await current()).draft.name, later);
  await tap(button("목록으로", confirm));
  await tap(rows.nth(1));
  await tap(button("이 버전으로 초안 복원", confirm));
  await shoot("confirm", true);
  await tap(button("초안 복원하기", confirm));
  await confirm.waitFor({ state: "detached" });
  await p.locator(".home-feedback").waitFor();
  const restored = await current();
  assert.deepEqual(restored.draft, first.draft);
  assert.deepEqual(restored.guide, first.guide);
  assert.equal(restored.versions[0].name, later);
  assert.equal(restored.versions[0].reason, "restored");
  assert.deepEqual(restored.published, second.published);
  at("delete one only");
  await tap(manage);
  await tap(rows.nth(2));
  await tap(button("이 버전 삭제", confirm));
  await tap(button("취소", confirm));
  assert.equal((await record.get()).exists, true);
  await tap(button("이 버전 삭제", confirm));
  await shoot("delete", true);
  await tap(button("영구 삭제", confirm));
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  assert.equal((await record.get()).exists, false);
  const remaining = await current();
  assert.deepEqual(remaining, { ...restored, versions: restored.versions.slice(0, 2) });
  await tap(confirm.locator(".dialog-close"));
  await p.reload();
  await tap(manage);
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  await tap(confirm.locator(".dialog-close"));
  await tap(p.getByRole("link", { name: "홈페이지 편집", exact: true }));
  await step(p, "menu");
  assert.equal(await p.locator('.gm-form [data-field="name"]').inputValue(), initial);
  await saved(p, site.ownerId);
});
