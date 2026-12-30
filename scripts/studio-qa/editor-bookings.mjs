import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, db, identity, sizes } from "./editor-fixtures.mjs";
import { addSlide, assertLayout, capture, go, publish, review, saved, step } from "./editor-actions.mjs";

async function scenario(size) {
  const [width] = size,
    user = identity();
  const ctx = await contextAt(size),
    guest = await contextAt(size);
  const p = await ctx.newPage(),
    visitor = await guest.newPage();
  const errors = [],
    bad = [],
    submissions = [];
  for (const page of [p, visitor]) {
    page.on("pageerror", (e) => errors.push(e.name));
    page.on("response", (r) => {
      if (r.url().includes("/bookings") && r.status() >= 400) bad.push(r.status());
    });
    page.on("request", (r) => {
      if (r.url().startsWith(base + "/api/public/bookings/") && r.method() === "POST")
        submissions.push(r.method());
    });
  }
  let stage = "booking slide";
  const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
  const btn = (name, root = p) => root.getByRole("button", { name, exact: true });
  const draft = p.locator(".event-dialog");
  const preview = p.locator(".plan-preview");
  async function shot(name) {
    await p.locator(".manager-account > div span").evaluateAll((nodes) =>
      nodes.forEach((n) => {
        n.textContent = "내 계정";
      }),
    );
    await capture(p, name + "-" + width);
  }
  const openMenu = async () => {
    await p.locator(".manager-frame").waitFor();
    if (width < 1000) await tap(p.locator(".manager-trigger"));
    return p.locator('.manager-links:visible [data-view="bookings"]');
  };
  const publicSite = async (slug) => {
    await visitor.goto("/" + slug);
    const row = visitor.locator(".event-row").filter({ hasText: "오후 커피 수업" });
    await row.scrollIntoViewIfNeeded();
    return row;
  };
  try {
    const first = await begin(p, { kind: "example", slug: "cafe" }, user),
      uid = first.ownerId;
    await addSlide(p, "services", "schedule", "booking");
    const schedule = p.locator(".work-canvas .schedule-block");
    await schedule.locator(".month-grid").waitFor();
    assert.equal((await saved(p, uid, "schedule")).draft.schedulePurpose, "booking");
    stage = "editor booking";
    await tap(btn("다음 달", schedule));
    await tap(schedule.locator(".month-grid button:enabled").nth(13));
    await draft.waitFor();
    assert.equal(await btn("예약 받기", draft).getAttribute("aria-pressed"), "true");
    await draft.getByLabel("일정 이름").fill("아침 커피 수업");
    await draft.getByLabel("시작 시각").fill("10:00");
    await draft.getByLabel("예약 정원").fill("3");
    await tap(btn("내 일정 공유", draft));
    assert.equal(await draft.getByLabel("예약 정원").count(), 0);
    await tap(btn("예약 받기", draft));
    assert.equal(await draft.getByLabel("예약 정원").inputValue(), "3");
    await assertLayout(p, "schedule purpose");
    if (width === 1440 || width === 390) await capture(p, "booking-editor-" + width);
    await tap(btn("초안에 적용", draft));
    await draft.waitFor({ state: "hidden" });
    const data = await saved(p, uid, "schedule");
    const entry = data.draft.schedule.find((e) => e.title === "아침 커피 수업");
    assert.equal(entry.bookingCapacity, 3);
    assert.equal(submissions.length, 0);
    stage = "draft only";
    await p.goto("/dashboard");
    const link = await openMenu();
    await link.waitFor();
    await tap(link);
    await p.locator(".booking-manager").waitFor();
    await p.locator(".booking-manager .plan-header").waitFor();
    assert.ok(await btn("예약 일정 추가").isEnabled());
    await p
      .locator(".plan-info")
      .getByText(/예약 일정은 초안/)
      .waitFor();
    await tap(btn("예약 일정 추가"));
    await draft.getByLabel("일정 이름").fill("점심 커피 수업");
    await draft.getByLabel("예약 정원").fill("4");
    await draft.getByLabel("시작일").fill(entry.date);
    await draft.getByLabel("시작 시각").fill("12:00");
    assert.equal(await btn("저장하고 공개", draft).count(), 0);
    await tap(btn("초안 저장", draft));
    await draft.waitFor({ state: "hidden" });
    const privateOffer = p.locator(".bm-plan").filter({ hasText: "점심 커피 수업" });
    await privateOffer.waitFor();
    const unpublished = (await db.doc("sites/" + uid).get()).data();
    assert.equal(unpublished.status, "draft");
    assert.equal(unpublished.published, null);
    assert.equal(
      unpublished.draft.schedule.find((item) => item.title === "점심 커피 수업").bookingCapacity,
      4,
    );
    await tap(btn("예약 미리보기"));
    await preview.getByRole("heading", { name: "예약 미리보기" }).waitFor();
    const focus = preview.locator(".event-row[data-plan-focus]");
    await focus.getByText("점심 커피 수업").waitFor();
    await focus.getByText(/4명 남음/).waitFor();
    assert.ok(await btn("예약 신청", focus).isDisabled());
    assert.equal(await btn("공개 화면", preview).count(), 0);
    assert.equal(await preview.locator("a[href^='http']").count(), 0);
    if (width >= 768) {
      await tap(btn("모바일 화면", preview));
      assert.ok((await preview.locator(".plan-viewport").boundingBox()).width <= 391);
      await tap(btn("넓은 화면", preview));
    }
    await assertLayout(p, "private booking preview");
    if ([390, 1440].includes(width)) await shot("booking-preview");
    await tap(preview.locator(".dialog-close"));
    await preview.waitFor({ state: "hidden" });
    await p.reload();
    await p.locator(".bm-toolbar button").filter({ hasText: "예약 일정" }).click();
    await privateOffer.waitFor();
    assert.equal(submissions.length, 0);
    stage = "publish";
    await p.goto("/dashboard/editor");
    await step(p, "schedule");
    await go(p, "review");
    await review(p);
    const { live } = await publish(p, uid);
    await p.goto("/dashboard/bookings");
    await p.locator(".booking-manager .plan-header").waitFor();
    stage = "add offer";
    await tap(btn("예약 일정 추가"));
    await draft.getByLabel("일정 이름").fill("오후 커피 수업");
    await draft.getByLabel("예약 정원").fill("2");
    await draft.getByLabel("시작일").fill(entry.date);
    await draft.getByLabel("시작 시각").fill("14:00");
    await draft.getByLabel("장소", { exact: true }).fill("테스트 작업실");
    await tap(btn("저장하고 공개", draft));
    await draft.waitFor({ state: "hidden" });
    const offer = p.locator(".bm-plan").filter({ hasText: "오후 커피 수업" });
    await offer.waitFor();
    await assertLayout(p, "booking plans");
    if ([1440, 390].includes(width)) await shot("booking-plans");
    await tap(btn("미리보기", offer));
    await p.locator(".plan-preview .event-row").filter({ hasText: "오후 커피 수업" }).waitFor();
    assert.equal(await p.locator(".plan-preview .booking-links button:enabled").count(), 0);
    await tap(p.locator(".plan-preview .dialog-close"));
    await p.locator(".plan-preview").waitFor({ state: "hidden" });
    assert.equal(submissions.length, 0);
    stage = "anonymous visitor";
    const row = await publicSite(live.slug);
    await row.getByText(/2명 남음/).waitFor();
    await tap(btn("예약 신청", row));
    const form = visitor.locator(".visitor-booking");
    await form.waitFor();
    await assertLayout(visitor, "booking form");
    if ([1440, 390].includes(width)) await capture(visitor, "booking-visitor-" + width);
    await form.getByLabel("이름", { exact: true }).fill("테스트 예약자");
    await form.getByLabel("연락처", { exact: true }).fill("010-0000-0000");
    await form.getByLabel("예약 인원").fill("2");
    await form.getByLabel("요청 사항").fill("우유 대신 두유로 부탁해요.");
    await tap(btn("예약 신청하기", form));
    assert.equal(submissions.length, 0);
    await form.getByRole("checkbox").check();
    await tap(btn("예약 신청하기", form));
    await form.getByText("예약을 신청했어요").waitFor();
    assert.equal(submissions.length, 1);
    await tap(btn("확인", form));
    await row.getByText("정원 마감").waitFor();
    // The owner tab is still open with the previous available-seat total.
    // A new preview must read the latest count without exposing the guest.
    await tap(btn("미리보기", offer));
    await preview.locator(".event-row[data-plan-focus]").getByText("정원 마감").waitFor();
    assert.equal(await preview.getByText(/테스트 예약자/).count(), 0);
    await tap(preview.locator(".dialog-close"));
    await preview.waitFor({ state: "hidden" });
    assert.equal(await btn("예약 신청", row).count(), 0);
    const ref = db.doc("publicSites/" + live.slug);
    assert.ok(!JSON.stringify((await ref.get()).data()).includes("테스트 예약자"));
    stage = "confirm";
    await p.goto("/dashboard/bookings");
    const request = p.locator(".bm-request").filter({ hasText: "테스트 예약자" });
    await request.waitFor();
    await assertLayout(p, "booking inbox");
    const detail = p.locator(".bm-detail");
    await tap(request);
    await detail.getByText("우유 대신 두유로 부탁해요.").waitFor();
    await detail.locator("textarea").fill("운영자만 보는 확인 메모");
    await tap(btn("예약 확정", detail));
    await request.getByText("확정", { exact: true }).waitFor();
    stage = "capacity";
    await p.locator(".bm-toolbar button").filter({ hasText: "예약 일정" }).click();
    await offer.getByText("정원 마감").waitFor();
    await tap(btn("미리보기", offer));
    await preview.locator(".event-row[data-plan-focus]").getByText("정원 마감").waitFor();
    assert.equal(await preview.locator(".event-row[data-plan-focus] .booking-links button").count(), 0);
    assert.equal(await preview.getByText(/테스트 예약자|운영자만 보는 확인 메모/).count(), 0);
    await tap(preview.locator(".dialog-close"));
    await preview.waitFor({ state: "hidden" });
    await tap(btn("신청자 보기", offer));
    await request.waitFor();
    await tap(request);
    await detail.waitFor();
    assert.equal(await detail.locator("textarea").inputValue(), "운영자만 보는 확인 메모");
    await assertLayout(p, "booking detail");
    stage = "cancel";
    await tap(btn("예약 취소", detail));
    await tap(btn("취소 확정", detail));
    await request.getByText("취소", { exact: true }).waitFor();
    await visitor.reload();
    await row.getByText(/2명 남음/).waitFor();
    assert.equal(await visitor.getByText(/테스트 예약자|운영자만 보는 확인 메모/).count(), 0);
    await tap(request);
    await tap(btn("내역 삭제", detail));
    await tap(btn("영구 삭제", detail));
    await detail.waitFor({ state: "hidden" });
    await p.locator(".bm-empty").waitFor();
    assert.ok((await db.collection("bookingBoxes/" + uid + "/reservations").get()).empty);
    assert.deepEqual(errors, []);
    assert.deepEqual(bad, []);
    console.log(
      "PASS booking",
      width,
      "editor, unpublished offer, preview, restore, publish, request, full, confirm, note, cancel, reopened, delete",
    );
  } catch (e) {
    console.error("FAIL booking", width, stage, errors, bad);
    await capture(p, "_booking-error-" + width).catch(() => {});
    await capture(visitor, "_booking-guest-" + width).catch(() => {});
    throw e;
  } finally {
    await Promise.all([ctx.close(), guest.close()]);
    await cleanup(user);
  }
}

const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes)
    if ((selected.length ? selected : [320, 390, 1440]).includes(size[0])) await scenario(size);
} finally {
  await closeQA();
}
