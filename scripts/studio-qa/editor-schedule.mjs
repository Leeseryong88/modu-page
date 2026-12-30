// An unpublished replacement must not send its example events to an older
// live homepage. Explicit calendar changes affect only the chosen event.
import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import {
  assertLayout,
  capture,
  field,
  go,
  publish,
  review,
  saved,
  step,
  exampleDetails,
} from "./editor-actions.mjs";
const label = process.env.QA_RUN || "schedule";
assert.match(label, /^[a-z0-9-]{1,40}$/);
const user = identity();
const context = await contextAt([375, 812]);
const p = await context.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.name));
const button = (name) => p.getByRole("button", { name, exact: true });
const dialog = p.locator(".plan-dialog");
async function action(name, status = 200) {
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/schedule" && r.request().method() === "PATCH"),
    dialog.getByRole("button", { name, exact: true }).click(),
  ]);
  assert.equal(response.status(), status, name);
  if (status === 200) await dialog.waitFor({ state: "detached" });
  return await response.json();
}
try {
  const { ownerId } = await begin(p, { kind: "example", slug: "diver" }, user);
  await go(p, "menu");
  await field(p, "name", "우리 바다 학교");
  await go(p, "review");
  await exampleDetails(p);
  await button("후기 영역 삭제하기").click();
  await review(p);
  const { site, live } = await publish(p, ownerId);
  const publicRecord = async () => (await db.doc("publicSites/" + site.slug).get()).data();
  const privateRecord = async () => (await db.doc("sites/" + ownerId).get()).data();
  const original = site.published.schedule;
  assert.ok(original.length >= 1);
  await p.goto("/examples/trainer");
  await p.locator(".example-use").click();
  await button("새로 시작").click();
  await button("기존 초안 보관 후 시작").click();
  await step(p, "hero");
  const replacement = await saved(p, ownerId, "hero");
  assert.deepEqual(await publicRecord(), live);
  const samples = replacement.draft.schedule;
  assert.ok(samples.length > 0 && samples.every((s) => !original.some((row) => row.id === s.id)));
  await p.goto("/dashboard/schedule");
  const sample = samples[0];
  await button(sample.title + " 수정").click();
  await assertLayout(p, "example schedule");
  await action("저장하고 공개", 400);
  await dialog.getByRole("alert").filter({ hasText: "예시 일정" }).waitFor();
  await button("취소").click();
  assert.deepEqual(await publicRecord(), live);
  assert.deepEqual(await privateRecord(), replacement);
  console.log("PASS unreviewed event blocked on the existing homepage");
  const name = "바다에 들어가기 전 준비 운동";
  await button("일정 추가").click();
  await dialog.getByLabel("일정 이름").fill(name);
  await dialog.getByLabel("시작일").fill("2032-04-12");
  await dialog.getByLabel("시작 시각").fill("11:30");
  await dialog.getByLabel("종료 시각").fill("12:30");
  await dialog.getByLabel("장소", { exact: true }).fill("오전 교실");
  const created = await action("초안 저장");
  const own = created.draft.schedule.find((e) => e.title === name);
  assert.ok(own);
  assert.deepEqual(created.draft, { ...replacement.draft, schedule: [...samples, own] });
  assert.deepEqual(await publicRecord(), live);
  const search = p.getByRole("searchbox", { name: "일정 검색" });
  await search.fill("오전 교실");
  assert.equal(await p.locator(".plan-row").count(), 1);
  await button(name + " 복제").click();
  assert.equal(await dialog.getByLabel("시작일").inputValue(), "2032-04-19");
  await dialog.getByLabel("일정 이름").fill("다음 주 준비 운동");
  const copied = await action("초안 저장");
  assert.equal(copied.draft.schedule.length, samples.length + 2);
  await button("다음 주 준비 운동 삭제").click();
  await button("취소").click();
  assert.deepEqual(await privateRecord(), copied);
  await button("다음 주 준비 운동 삭제").click();
  const one = await action("일정 삭제");
  assert.deepEqual(one.draft, created.draft);
  assert.deepEqual(await publicRecord(), live);
  console.log("PASS new draft event, search, next week, cancel and remove");
  await p.setViewportSize({ width: 1440, height: 900 });
  await button(name + " 수정").click();
  await assertLayout(p, "public schedule");
  const posted = await action("저장하고 공개");
  assert.deepEqual(posted.published, { ...live.content, schedule: [...original, own] });
  assert.deepEqual((await publicRecord()).content, posted.published);
  await button(name + " 수정").click();
  await dialog.getByLabel("장소", { exact: true }).fill("해변 강의실");
  const updated = await action("저장하고 반영");
  assert.deepEqual(updated.published, {
    ...live.content,
    schedule: [...original, { ...own, place: "해변 강의실" }],
  });
  assert.deepEqual((await publicRecord()).content, updated.published);
  await button(name + " 삭제").click();
  await dialog.getByText(/공개 홈페이지에서도/).waitFor();
  const deleted = await action("일정 삭제");
  assert.deepEqual(deleted.draft, replacement.draft);
  assert.deepEqual((await publicRecord()).content, live.content);
  await p.goto("/dashboard/editor");
  await step(p, "hero");
  const restored = await saved(p, ownerId, "hero");
  assert.deepEqual(restored.draft, replacement.draft);
  assert.deepEqual(restored.published, site.published);
  assert.deepEqual(errors, []);
  console.log(
    "PASS publish, change and remove one event without touching other live content or the new template",
  );
} catch (error) {
  process.exitCode = 1;
  console.error(
    "FAIL schedule",
    error.name,
    error.message.split("\n").slice(0, 3).join(" ").slice(0, 150),
    error.stack
      .split("\n")
      .filter((l) => l.includes("editor-schedule"))
      .map((s) => s.split("mjs:")[1]?.split(")")[0]),
  );
  await capture(p, label + "-failure").catch(() => {});
} finally {
  await context.close();
  try {
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
