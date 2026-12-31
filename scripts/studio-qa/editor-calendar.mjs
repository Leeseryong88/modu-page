// Exercise a single calendar through the same editor a new owner sees.
// No live requests or fixtures written to the production project.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import {
  addSlide,
  assertLayout,
  capture,
  restoreSlide,
  field,
  go,
  manage,
  openMap,
  publish,
  review,
  saved,
  step,
  clearExamples,
} from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size, hasCalendar = false) {
  const [width] = size,
    ctx = await contextAt(size),
    p = await ctx.newPage(),
    user = identity(),
    errors = [];
  const canvas = p.locator(".work-canvas"),
    cal = canvas.locator(".schedule-block"),
    modal = p.locator(".slide-dialog");
  const option = modal.locator('[data-slide-type="schedule"]');
  const tap = async (element) => (width <= 768 ? element.tap() : element.click());
  const frame = () =>
    p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const layout = async (map) => {
    await frame();
    return map.evaluate((el) => {
      const box = el.querySelector(".strip-viewport");
      return [
        box.scrollTop,
        box.scrollHeight,
        ...[...el.querySelectorAll(".strip-paper,.strip-zone,[data-label],.strip-add,.strip-finish")].map(
          (node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return [x, y, width, height].map((v) => Math.round(v * 10));
          },
        ),
      ];
    });
  };
  p.on("pageerror", (e) => errors.push(e.name));
  let stage = "start";
  async function pick(taken, place = "hero", status = "이미 사용 중") {
    const map = await openMap(p);
    await p.evaluate(() => document.fonts.ready);
    const initial = await layout(map);
    if (width < 1024) await tap(map.locator(".strip-add"));
    else assert.equal(await map.locator(".strip-add").count(), 0);
    assert.deepEqual(await layout(map), initial, "thumbnail, names, and scroll must stay fixed");
    assert.equal(await map.locator(".strip-gap").count(), 0);
    if (width < 1024) assert.equal(await map.locator(".strip-pin").count(), 1);
    const after = map.locator('[data-after="' + place + '"]');
    await after.scrollIntoViewIfNeeded();
    if (width >= 1024) {
      await after.hover();
      assert.equal(await after.evaluate((el) => getComputedStyle(el).opacity), "1");
      assert.equal(await map.locator(".strip-boundary:hover").count(), 1);
    }
    await tap(after);
    await option.waitFor();
    assert.equal(await option.count(), 1);
    assert.equal(await option.isDisabled(), taken);
    assert.ok((await option.textContent()).includes("일정(달력)"));
    if (taken) assert.ok((await option.textContent()).includes(status));
    await assertLayout(p, "calendar picker");
    if ([320, 390, 1440].includes(width) && !hasCalendar) {
      if (taken && status === "이미 사용 중") await capture(p, "calendar-taken-" + width);
      else if (!taken) await capture(p, "calendar-ready-" + width);
    }
    if (taken) {
      await modal.locator(".dialog-close").click();
      await modal.waitFor({ state: "detached" });
    }
  }
  try {
    const site = await begin(p, { kind: "example", slug: hasCalendar ? "diver" : "cafe" }, user);
    const uid = site.ownerId;
    if (hasCalendar) {
      stage = "existing";
      await pick(true);
      await go(p, "schedule", false);
      assert.equal(await cal.locator(".month-grid").count(), 0, "legacy list kept");
      await tap(cal.getByRole("button", { name: "달력", exact: true }));
      await cal.locator(".month-grid").waitFor();
      assert.deepEqual((await saved(p, uid, "schedule")).draft, site.draft);
      console.log("PASS existing calendar", width);
      return;
    }
    stage = "insert";
    await pick(false, "services");
    await tap(option);
    await tap(p.locator('.slide-purpose [data-purpose="share"]'));
    await step(p, "schedule");
    await cal.locator(".month-grid").waitFor();
    const inserted = (await saved(p, uid, "schedule")).draft;
    assert.equal(inserted.scheduleView, "calendar");
    const order = inserted.navigation.order;
    assert.equal(order.filter((id) => id === "schedule").length, 1);
    assert.equal(order[order.indexOf("services") + 1], "schedule");
    assert.deepEqual(inserted.projects, site.draft.projects);
    stage = "empty calendar";
    await pick(true);
    await step(p, "schedule");
    assert.deepEqual((await saved(p, uid, "schedule")).draft, inserted);
    await p.locator(".work-bar .button").click();
    await cal.locator(".month-grid").waitFor();
    assert.equal(await cal.locator(".month-grid button:enabled").count(), 0);
    await p.locator(".work-bar .button").click();
    await step(p, "schedule");
    stage = "add date";
    await tap(cal.getByRole("button", { name: "다음 달" }));
    const empty = cal.locator(".month-grid button:enabled").nth(14);
    const date = await empty.getAttribute("data-date");
    assert.match(date, /^\d{4}-\d\d-15$/);
    const dialog = p.locator(".event-dialog");
    await tap(empty);
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel("시작일").inputValue(), date);
    await dialog.getByRole("button", { name: "취소" }).click();
    assert.deepEqual((await saved(p, uid)).draft, inserted);
    await tap(empty);
    await dialog.getByLabel("일정 이름").fill("커피와 함께하는 토요일");
    await dialog.getByLabel("시작 시각", { exact: false }).fill("13:00");
    assert.equal(await dialog.locator("select").count(), 0);
    await dialog.getByRole("button", { name: "1시간", exact: true }).click();
    assert.equal(await dialog.getByLabel("종료 시각").inputValue(), "14:00");
    await dialog.getByLabel("장소", { exact: true }).fill("안쪽 테이블");
    await dialog.locator("button[type=submit]").click();
    await dialog.waitFor({ state: "detached" });
    await cal.locator(".event-row").getByText("커피와 함께하는 토요일", { exact: true }).waitFor();
    const edited = (await saved(p, uid, "schedule")).draft;
    assert.equal(edited.schedule.length, 1);
    assert.equal(edited.schedule[0].date, date);
    assert.equal(edited.schedule[0].start, "13:00");
    assert.equal(edited.schedule[0].end, "14:00");
    assert.equal(edited.schedule[0].status, "notice");
    assert.equal(edited.schedule[0].place, "안쪽 테이블");
    await assertLayout(p, "calendar with event");
    if ([390, 1440].includes(width)) {
      await cal.locator(".month-grid").scrollIntoViewIfNeeded();
      await capture(p, "calendar-edit-" + width);
      assert.deepEqual(await accessibilityIssues(p), [], "calendar accessibility");
    }
    stage = "reload";
    await p.reload();
    await step(p, "schedule");
    await cal.locator(".month-grid .month-bar").waitFor();
    assert.deepEqual((await saved(p, uid)).draft, edited);
    stage = "pending removal";
    await manage(p, "해당 영역 삭제하기");
    await pick(true, "services", "복구 가능");
    await restoreSlide(p, "schedule");
    await go(p, "schedule", false);
    assert.deepEqual((await saved(p, uid)).draft.schedule, edited.schedule);
    await pick(true);
    await step(p, "schedule");
    stage = "final removal";
    await manage(p, "해당 영역 삭제하기");
    await go(p, "review");
    await saved(p, uid);
    await p.getByRole("button", { name: "비공개 저장", exact: true }).click();
    await p.getByRole("button", { name: "삭제하고 저장", exact: true }).click();
    await p.locator(".gs-review .removal-summary").waitFor({ state: "detached" });
    const clean = (await saved(p, uid)).draft;
    assert.equal(clean.scheduleView, undefined);
    assert.equal(clean.schedule?.length || 0, 0);
    stage = "reinsert";
    await addSlide(p, "hero", "schedule");
    await cal.locator(".month-grid").waitFor();
    assert.equal((await saved(p, uid)).draft.navigation.order.filter((id) => id === "schedule").length, 1);
    if ([390, 1440].includes(width)) {
      stage = "public calendar";
      await tap(cal.locator(".month-grid button").nth(10));
      await dialog.getByLabel("일정 이름").fill("오전 체험");
      await dialog.getByRole("button", { name: "여러 날" }).click();
      await dialog.locator("button[type=submit]").click();
      await dialog.waitFor({ state: "detached" });
      await tap(cal.locator(".month-grid button").nth(15));
      await dialog.getByRole("button", { name: "예약 받기" }).click();
      await dialog.getByLabel("일정 이름").fill("개별 상담");
      await dialog.locator("button[type=submit]").click();
      await dialog.waitFor({ state: "detached" });
      await go(p, "contact");
      await field(p, "email", "contact@example.test");
      await go(p, "review");
      await clearExamples(p);
      await review(p);
      const { site: publicSite } = await publish(p, uid);
      const visitor = await contextAt(size);
      try {
        const v = await visitor.newPage();
        await v.goto("/" + publicSite.slug);
        const view = v.locator(".schedule-block");
        await view.locator(".month-grid .month-bar").first().waitFor();
        assert.equal(await view.count(), 1);
        await view.getByRole("tab", { name: "내 일정" }).click();
        assert.equal(await view.locator(".month-grid button:enabled").count(), 2);
        await view.locator(".month-grid button:enabled").last().click();
        await view.locator(".event-row").getByText("오전 체험", { exact: true }).waitFor();
        await view.getByRole("tab", { name: "예약하기" }).click();
        assert.equal(await view.locator(".event-row").count(), 1);
        await view.locator(".event-row").getByText("개별 상담", { exact: true }).waitFor();
        await view.getByRole("button", { name: "목록", exact: true }).click();
        assert.equal(await view.locator(".month-grid").count(), 0);
        await assertLayout(v, stage);
      } finally {
        await visitor.close();
      }
    }
    assert.deepEqual(errors, []);
    console.log("PASS calendar", width, stage);
  } catch (e) {
    process.exitCode = 1;
    console.log(
      "FAIL calendar",
      width,
      stage,
      e.message.slice(0, 370),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-2),
    );
    await capture(p, "calendar-fail-" + width).catch(() => {});
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes)
    if (!selected.length || selected.includes(size[0])) {
      await check(size);
      if ([320, 1440].includes(size[0])) await check(size, true);
    }
} finally {
  await closeQA();
}
