import assert from "node:assert/strict";
import { base, begin, cleanup, closeQA, contextAt, db, identity, sizes } from "./editor-fixtures.mjs";
import { addSlide, assertLayout, capture, go, publish, review, saved, step } from "./editor-actions.mjs";

async function test(size, without = false) {
  const [width] = size,
    user = identity(),
    ctx = await contextAt(size),
    p = await ctx.newPage();
  const errors = [],
    patches = [];
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (req) => {
    if (req.url() === base + "/api/site/schedule" && req.method() === "PATCH") patches.push(req.method());
  });
  const btn = (name, root = p) => root.getByRole("button", { name, exact: true });
  const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
  const preview = p.locator(".plan-preview");
  const close = async () => {
    await tap(preview.locator(".dialog-close"));
    await preview.waitFor({ state: "hidden" });
  };
  const manager = async () => {
    await p.goto("/dashboard/schedule");
    await p.locator(".plan-header").waitFor();
    await assertLayout(p, "plan layout");
  };
  let stage = "editor";
  try {
    const site = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = site.ownerId;
    if (!without) {
      await addSlide(p, "services", "schedule");
      await saved(p, uid, "schedule");
    }
    stage = "unpublished";
    await manager();
    if (without) {
      assert.ok(await btn("일정 추가").isDisabled());
      assert.equal(await btn("일정 미리보기").count(), 0);
      await p
        .locator(".plan-info")
        .getByText(/홈페이지에 달력을 추가/)
        .waitFor();
      await p.goto("/dashboard/bookings");
      await p
        .locator(".booking-manager .plan-info")
        .getByText(/홈페이지에 달력을 추가/)
        .waitFor();
      assert.ok(await btn("예약 일정 추가").isDisabled());
      assert.equal(await btn("예약 미리보기").count(), 0);
      assert.equal(await p.locator(".plan-info a").getAttribute("href"), "/dashboard/editor");
      await assertLayout(p, "missing calendar");
      await p.locator(".manager-account > div span").evaluateAll((nodes) =>
        nodes.forEach((n) => {
          n.textContent = "내 계정";
        }),
      );
      await capture(p, "calendar-required-" + width);
    } else {
      assert.ok(await btn("일정 추가").isEnabled());
      await tap(btn("일정 추가"));
      const modal = p.locator(".event-dialog");
      await modal.getByLabel("일정 이름").fill("공개 전 연습");
      assert.equal(await modal.locator(".schedule-purpose,.booking-capacity").count(), 0);
      await modal.getByLabel("시작일").fill("2031-03-05");
      assert.equal(await btn("저장하고 공개", modal).count(), 0);
      await tap(btn("초안 저장", modal));
      await modal.waitFor({ state: "hidden" });
      await p.reload();
      await tap(btn("공개 전 연습 미리보기"));
      await preview.locator(".event-row[data-plan-focus]").getByText("공개 전 연습").waitFor();
      assert.equal(await btn("공개 화면", preview).count(), 0);
      await close();
      assert.equal(patches.length, 1);
      // A calendar configured to share information also accepts an individual appointment.
      await p.goto("/dashboard/bookings");
      await tap(btn("예약 일정 추가"));
      await modal.getByLabel("일정 이름").fill("예약 연습");
      await modal.getByLabel("시작일").fill("2031-03-09");
      await modal.getByLabel("예약 정원").fill("7");
      await tap(btn("초안 저장", modal));
      await modal.waitFor({ state: "hidden" });
      await tap(btn("예약 미리보기"));
      await preview
        .locator(".event-row[data-plan-focus]")
        .getByText(/7명 남음/)
        .waitFor();
      await close();
      const offer = p.locator(".bm-plan").filter({ hasText: "예약 연습" });
      await offer.waitFor();
      assert.equal(await p.locator(".bm-plan").count(), 1);
      await manager();
      await btn("공개 전 연습 미리보기").waitFor();
      assert.equal(await p.locator(".plan-row").count(), 1);
      await tap(btn("일정 미리보기"));
      await preview.locator(".event-row").getByText("공개 전 연습").waitFor();
      assert.equal(await preview.getByText("예약 연습").count(), 0);
      await close();
      await tap(btn("공개 전 연습 삭제"));
      await tap(btn("일정 삭제", p.locator(".plan-dialog")));
      await p.locator(".plan-dialog").waitFor({ state: "hidden" });
      await p.goto("/dashboard/bookings");
      await tap(btn("삭제", offer));
      await tap(btn("일정 삭제", p.locator(".plan-dialog")));
      await p.locator(".plan-dialog").waitFor({ state: "hidden" });
      const draftSite = (await db.doc("sites/" + uid).get()).data();
      assert.equal(draftSite.status, "draft");
      assert.equal(draftSite.draft.schedulePurpose, "share");
      assert.deepEqual(draftSite.draft.schedule, []);
      assert.equal(draftSite.published, null);
      assert.equal(patches.length, 4);
      patches.length = 0;
    }
    assert.deepEqual(patches, []);
    stage = "publish";
    await p.goto("/dashboard/editor");
    await step(p, without ? "hero" : "schedule");
    await go(p, "review");
    await review(p);
    const { site: live } = await publish(p, uid);
    await manager();
    if (without) {
      stage = "no schedule";
      assert.equal(await btn("일정 추가").isDisabled(), true);
      await p.getByText(/일정\(달력\)/).waitFor();
      assert.equal(await btn("일정 미리보기").count(), 0);
      assert.deepEqual(patches, []);
      await p.goto("/dashboard/bookings");
      await p
        .locator(".plan-info")
        .getByText(/홈페이지에 달력을 추가/)
        .waitFor();
      assert.ok(await btn("예약 일정 추가").isDisabled());
      assert.deepEqual(errors, []);
      console.log("PASS draft and published missing calendar", width);
      return;
    }
    stage = "empty calendar";
    assert.ok(await btn("일정 추가").isEnabled());
    await tap(btn("일정 미리보기"));
    await preview.locator(".month-grid").waitFor();
    await preview.getByText("등록된 일정이 없습니다.").waitFor();
    await close();
    stage = "add";
    const title = "한여름 커피 교실";
    await tap(btn("일정 추가"));
    const dialog = p.locator(".plan-dialog");
    await dialog.getByLabel("일정 이름").fill(title);
    await dialog.getByLabel("시작일").fill("2032-08-15");
    await dialog.getByLabel("장소", { exact: true }).fill("로스팅 스튜디오");
    await tap(btn("저장하고 공개", dialog));
    await dialog.waitFor({ state: "hidden" });
    const item = p.locator(".plan-row").filter({ hasText: title });
    await item.waitFor();
    assert.equal(patches.length, 1);
    assert.equal((await db.doc("publicSites/" + live.slug).get()).data().content.schedule[0].title, title);
    stage = "preview";
    await tap(btn(title + " 미리보기", item));
    await preview.locator(".event-row[data-plan-focus]").filter({ hasText: title }).waitFor();
    await preview.getByText("로스팅 스튜디오").waitFor();
    assert.equal(await preview.locator("[data-part]:not([data-part=schedule])").count(), 0);
    await assertLayout(p, "schedule preview");
    if ([320, 390, 1440].includes(width)) {
      await p.locator(".manager-account > div span").evaluateAll((nodes) =>
        nodes.forEach((node) => {
          node.textContent = "내 계정";
        }),
      );
      await capture(p, "schedule-preview-" + width);
    }
    if (width >= 768) {
      await tap(btn("모바일 화면", preview));
      assert.ok((await preview.locator(".plan-viewport").boundingBox()).width <= 391);
      await tap(btn("넓은 화면", preview));
    }
    assert.equal(await btn("링크 복사", preview).count(), 1);
    if (width === 1440) {
      await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
      await tap(btn("링크 복사", preview));
      await preview.getByText("일정 링크를 복사했어요.").waitFor();
      const link = await p.evaluate(() => navigator.clipboard.readText());
      assert.equal(link, base + "/" + live.slug + "#schedule");
      const visitor = await ctx.newPage();
      try {
        await visitor.goto(link);
        await visitor.locator(".event-row").getByText(title).waitFor();
        const read = (root) =>
          root.locator(".event-row").evaluateAll((entries) => entries.map((el) => el.textContent.trim()));
        assert.deepEqual(await read(visitor), await read(preview));
        assert.equal(
          await visitor.locator(".event-nav").innerText(),
          await preview.locator(".event-nav").innerText(),
        );
      } finally {
        await visitor.close();
      }
    }
    await tap(btn("목록", preview));
    await preview.getByText(title).waitFor();
    await close();
    stage = "draft comparison";
    await tap(btn(title + " 수정", item));
    await dialog.getByLabel("일정 이름").fill("다음 공개 때 바꿀 제목");
    await tap(btn("초안 저장", dialog));
    await dialog.waitFor({ state: "hidden" });
    await tap(btn("다음 공개 때 바꿀 제목 미리보기"));
    await preview.getByText("다음 공개 때 바꿀 제목").waitFor();
    assert.equal(await btn("링크 복사", preview).count(), 0);
    await tap(btn("공개 화면", preview));
    await preview.getByText(title).waitFor();
    assert.equal(await preview.getByText("다음 공개 때 바꿀 제목").count(), 0);
    await close();
    stage = "expired";
    await db.doc("sites/" + uid).update({ accessUntil: Date.now() - 1000 });
    await db.doc("publicSites/" + live.slug).update({ accessUntil: Date.now() - 1000 });
    await manager();
    assert.ok(await btn("일정 추가").isEnabled());
    assert.ok(await btn("다음 공개 때 바꿀 제목 복제").isEnabled());
    await tap(btn("다음 공개 때 바꿀 제목 복제"));
    assert.equal(await btn("저장하고 공개", dialog).count(), 0);
    await dialog.getByLabel("일정 이름").fill("공개 만료 후 복제");
    await tap(btn("초안 저장", dialog));
    await dialog.waitFor({ state: "hidden" });
    await btn("공개 만료 후 복제 미리보기").waitFor();
    assert.equal((await db.doc("publicSites/" + live.slug).get()).data().content.schedule.length, 1);
    assert.equal(await btn("다음 공개 때 바꿀 제목 수정").isEnabled(), true);
    assert.equal(patches.length, 3);
    assert.deepEqual(errors, []);
    console.log(
      "PASS schedule access",
      width,
      "unpublished, share and booking, publish, compare, private copy after expiry",
    );
  } catch (e) {
    console.error("FAIL schedule access", width, stage, e.message.slice(0, 330), errors);
    await capture(p, "schedule-access-failure-" + width).catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  if (!selected.length || selected.includes(0)) {
    await test([390, 844], true);
    await test([1440, 900], true);
  }
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await test(size);
} finally {
  await closeQA();
}
