import { describe, expect, it, vi } from "vitest";
import { photoExample, workshop } from "@/app/use-cases/photo-example";
import { getExample } from "@/lib/examples";
import { availability, bookingKey, bookingStarted, mayDeleteBooking, remainingFor, resolveChoice, usageKeys } from "@/lib/booking-details";
import { bookingInput, bookingUpdate } from "@/lib/bookings";
import { datesFor, timesFor } from "@/lib/booking-plan";
import { calendarWeeks } from "@/lib/calendar-weeks";
import { blankEvent, copyEvent, moveEvent, submittedEvent, withDuration, offersBookings, scheduleAccess, scheduleLink, scheduleRows } from "@/lib/schedule";
import { contentSchema, EMPTY_CONTENT, type SiteRecord } from "@/lib/schema";
import { eventSchema, navigationFor, onlyVisible } from "@/lib/site-structure";

const appointment = {
  ...blankEvent("2035-03-02", "booking"),
  title: "커피 수업",
  start: "09:00",
  bookingCapacity: 4,
};
const input = {
  eventId: appointment.id,
  eventKey: bookingKey(appointment),
  name: "방문자",
  phone: "010-0000-0000",
  message: "",
  requestId: crypto.randomUUID(),
  people: 1,
  website: "",
  consent: true,
};
describe("공방 활용 사례", () => {
  it("한국 시간으로 다음 토요일의 빈자리를 보여 주고 원본에는 수업을 추가하지 않는다", () => {
    const example = getExample("workshop")!;
    const before = structuredClone(example);
    const [[id, reserved]] = Object.entries(workshop.seats);
    const clock = vi.spyOn(Date, "now");
    try {
      for (const [utc, saturday] of [
        ["2026-12-31T14:59:59Z", "2027-01-02"],
        ["2027-01-01T14:59:59Z", "2027-01-02"],
        ["2027-01-01T15:00:00Z", "2027-01-09"],
      ]) {
        clock.mockReturnValue(Date.parse(utc));
        const preview = contentSchema.parse(photoExample(example).content);
        const [lesson] = preview.schedule!;
        expect(lesson.date).toBe(saturday);
        expect(lesson.start).toBe("14:00");
        expect(lesson.id).toBe(id);
        expect(availability(lesson, reserved)).toMatchObject({ state: "open", remaining: 2 });
      }
      expect(example).toEqual(before);
    } finally {
      clock.mockRestore();
    }
  });

  it("다른 사진의 미리보기에는 해당 홈페이지의 본문을 그대로 쓴다", () => {
    for (const slug of ["interior", "portfolio"]) {
      const example = getExample(slug)!;
      expect(photoExample(example).content).toBe(example.content);
    }
  });
});

describe("일정 공유와 예약 받기", () => {
  it("기존 공유용 자료는 바꾸지 않고 선택한 예약 일정에만 정원을 저장한다", () => {
    const legacy = { ...blankEvent("2035-04-11"), title: "행사", url: "https://example.test/apply" };
    expect(eventSchema.parse(legacy)).toEqual(legacy);
    const share = { ...EMPTY_CONTENT, schedule: [legacy] };
    expect(offersBookings(share)).toBe(false);
    expect(offersBookings({ ...share, schedulePurpose: "booking" })).toBe(true);
    expect(offersBookings({ ...share, schedule: [legacy, appointment] })).toBe(true);
    expect(offersBookings({ ...EMPTY_CONTENT, schedulePurpose: "booking", scheduleView: "calendar" })).toBe(
      true,
    );
    expect(
      contentSchema.parse({ ...share, schedulePurpose: "booking", schedule: [legacy, appointment] }).schedule,
    ).toEqual([legacy, appointment]);
  });
  it("복제한 회차는 별도 예약을 받고 사진과 글은 살아 있다", () => {
    const copy = copyEvent(appointment);
    expect(copy.id).not.toBe(appointment.id);
    expect(copy.date).toBe("2035-03-09");
    expect(copy.bookingCapacity).toBe(4);
    expect(bookingKey(copy)).not.toEqual(bookingKey(appointment));
  });
  it("일정 영역 삭제 시 공개 데이터에서 예약 설정도 제외한다", () => {
    const draft = {
      ...EMPTY_CONTENT,
      schedulePurpose: "booking" as const,
      schedule: [appointment],
      navigation: { ...navigationFor(EMPTY_CONTENT), hidden: ["schedule" as const] },
    };
    expect(offersBookings(draft)).toBe(false);
    expect(onlyVisible(draft).schedulePurpose).toBeUndefined();
    expect(onlyVisible(draft).schedule).toEqual([]);
  });
  it("달력이 있는 초안만 추가를 허용하며 공개본은 별도로 확인한다", () => {
    const calendar = { ...EMPTY_CONTENT, scheduleView: "calendar" as const };
    const site = { draft: calendar, published: null, status: "draft", slug: null } as SiteRecord;
    expect(scheduleAccess(site)).toMatchObject({
      canAdd: true,
      canPublish: false,
      canSeeDraft: true,
      canSeeLive: false,
    });
    expect(scheduleAccess({ ...site, draft: EMPTY_CONTENT }).canAdd).toBe(false);
    const live = { ...site, status: "published" as const, slug: "calendar", published: calendar };
    expect(scheduleAccess(live)).toMatchObject({ canAdd: true, canPublish: true, canSeeLive: true });
    expect(scheduleAccess({ ...live, published: EMPTY_CONTENT })).toMatchObject({
      canAdd: true,
      canPublish: false,
    });
    expect(scheduleAccess({ ...live, draft: EMPTY_CONTENT })).toMatchObject({
      canAdd: false,
      canPublish: false,
      canSeeLive: true,
    });
    expect(scheduleAccess({ ...live, accessUntil: Date.now() - 1 })).toMatchObject({
      canAdd: true,
      canPublish: false,
      canSeeLive: false,
    });
  });
  it("관리 화면은 홈페이지 기본값이나 접수 상태와 관계없이 용도별로 일정을 나눈다", () => {
    const info = { ...blankEvent(appointment.date), title: "행사 안내", status: "open" as const };
    const paused = { ...appointment, status: "notice" as const };
    const closed = { ...copyEvent(appointment), status: "closed" as const };
    const site = {
      draft: { schedulePurpose: "booking", schedule: [info, paused] },
      published: { schedule: [info, closed] },
      status: "published",
    } as SiteRecord;
    expect(scheduleRows(site, "share").map((row) => row.entry)).toEqual([info]);
    expect(scheduleRows(site, "booking").map((row) => row.entry)).toEqual([paused, closed]);
    expect(scheduleRows(site, "booking")[1].onlyPublic).toBe(true);
    expect(scheduleLink("/site", [info, paused], "share")).toBe("/site?schedule=share#schedule");
    expect(scheduleLink("/site", [info, paused], "booking")).toBe("/site?schedule=booking#schedule");
    expect(scheduleLink("/site", [info], "share")).toBe("/site#schedule");
    expect(scheduleLink("/site", [paused], "share")).toBeUndefined();
  });
  it("용도를 바꾼 초안은 해당 관리 화면에만 표시하고 공개본과의 차이를 유지한다", () => {
    const share = { ...appointment } as Partial<typeof appointment>;
    delete share.bookingCapacity;
    const site = {
      draft: { schedule: [share] },
      published: { schedule: [appointment] },
      status: "published",
    } as SiteRecord;
    expect(scheduleRows(site, "share")[0]).toMatchObject({ changed: true, live: appointment });
    expect(scheduleRows(site, "booking")).toEqual([]);
    const reverse = { ...site, draft: site.published!, published: site.draft };
    expect(scheduleRows(reverse, "booking")[0].changed).toBe(true);
    expect(scheduleRows(reverse, "share")).toEqual([]);
  });
  it.each([0, -1, 1.25, 1000, "1", null])("정원과 신청 인원을 제한한다 (%s)", (count) => {
    expect(eventSchema.safeParse({ ...appointment, bookingCapacity: count }).success).toBe(false);
    expect(bookingInput.safeParse({ ...input, people: count }).success).toBe(false);
  });
  it("한국 시간 시작 직전까지만 예약을 허용한다", () => {
    const now = Date.parse("2035-03-02T00:00:00.000Z");
    expect(bookingStarted(appointment, now - 1)).toBe(false);
    expect(bookingStarted(appointment, now)).toBe(true);
    expect(bookingStarted({ ...appointment, start: "" }, now + 15 * 3600000 - 1)).toBe(false);
    expect(bookingStarted({ ...appointment, start: "" }, now + 15 * 3600000)).toBe(true);
    expect(availability(appointment, 4, now - 1).state).toBe("full");
    expect(availability(appointment, 1, now - 1).remaining).toBe(3);
    expect(availability({ ...appointment, status: "closed" }, 1, now - 1).state).toBe("closed");
    expect(availability({ ...appointment, status: "notice" }, 1, now - 1).state).toBe("closed");
  });
  it("연락처, 동의, 입력 범위와 수정 권한은 서버 필드로 제한한다", () => {
    expect(bookingInput.parse(input)).toEqual(input);
    for (const patch of [
      { consent: false },
      { phone: "1" },
      { name: " " },
      { message: "a".repeat(501) },
      { website: "spam" },
      { status: "confirmed" },
      { ownerId: "other" },
      { note: "private" },
    ])
      expect(bookingInput.safeParse({ ...input, ...patch }).success).toBe(false);
    expect(
      bookingUpdate.safeParse({ action: "update", id: input.requestId, note: "", status: "confirmed" })
        .success,
    ).toBe(false);
  });
});

describe("공개 달력과 일정 입력", () => {
  it("월 경계에서 자르고 토요일 다음 줄에서 같은 제목을 이어 표시한다", () => {
    const trip = { ...blankEvent("2031-12-30"), until: "2032-01-05", title: "겨울 기획전" };
    const january = calendarWeeks("2032-01", [trip]);
    expect(january[0].segments[0]).toMatchObject({ column: 4, width: 3, before: true, after: true, event: trip });
    expect(january[1].segments[0]).toMatchObject({ column: 0, width: 2, before: true, after: false, event: trip });
    expect(january.flatMap((w) => w.days).filter((d) => d.titles.length)).toHaveLength(5);
    expect(calendarWeeks("2032-02", [trip]).flatMap((w) => w.segments)).toEqual([]);
  });

  it("여러 날 일정을 먼저 배치하고 겹친 일정의 나머지 개수를 날짜별로 표시한다", () => {
    const day = { ...blankEvent("2032-01-12"), title: "특강" };
    const span = { ...blankEvent("2032-01-12"), until: "2032-01-16", title: "전시" };
    const second = { ...blankEvent("2032-01-12"), title: "모임" };
    const next = { ...blankEvent("2032-01-13"), title: "상담" };
    const week = calendarWeeks("2032-01", [day, second, span, next])[2];
    expect(week.rows).toBe(3);
    expect(week.segments.map((s) => [s.event.title, s.lane])).toEqual([
      ["전시", 0], ["특강", 1], ["모임", 2], ["상담", 1],
    ]);
    expect(week.days[1]).toMatchObject({ titles: ["전시", "특강", "모임"], more: 0 });
    const busy = calendarWeeks("2032-01", [day, second, span, next,
      { ...blankEvent(day.date), title: "리허설" }, { ...blankEvent(day.date), title: "발표" }])[2];
    expect(busy.days[1].more).toBe(2);
    expect(busy.days[2].more).toBe(0);
    expect(busy.segments).toEqual(week.segments);
    expect(calendarWeeks("2032-01", []).every((w) => w.rows === 3)).toBe(true);
  });

  it("겹치는 날에만 더보기로 표시하고 빈자리가 생기면 기간 막대를 이어 그린다", () => {
    const full = [1, 2, 3].map((n) => ({
      ...blankEvent("2032-01-11"), until: "2032-01-12", title: "공연 " + n,
    }));
    const extra = { ...blankEvent("2032-01-12"), until: "2032-01-15", title: "전시" };
    const week = calendarWeeks("2032-01", [...full, extra])[2];
    expect(week.days.map((day) => day.more)).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(week.segments.at(-1)).toMatchObject({ event: extra, column: 2, width: 3, before: true, after: false });
  });

  it("시작일 변경 시 기간을 유지하고 자정을 넘기는 종료 시각도 계산한다", () => {
    const late = { ...blankEvent("2032-02-28"), title: "야간 작업", start: "23:30" };
    const event = withDuration(late, 90);
    expect(event).toMatchObject({ until: "2032-02-29", end: "01:00" });
    expect(moveEvent(event, "2032-12-31").until).toBe("2033-01-01");
    expect(withDuration({ ...event, start: "13:00" }, 60)).toMatchObject({ until: "", end: "14:00" });
    expect(eventSchema.safeParse(event).success).toBe(true);
  });

  it("내 일정은 안내로 저장하고 예약 마감과 기존 자료는 보존한다", () => {
    const legacy = { ...blankEvent(), status: "open" as const };
    expect(blankEvent().status).toBe("notice");
    expect(submittedEvent(legacy).status).toBe("notice");
    expect(legacy.status).toBe("open");
    expect(blankEvent(undefined, "booking").status).toBe("open");
    expect(submittedEvent({ ...appointment, status: "closed" }).status).toBe("closed");
  });
});

describe("예약 방식에 맞는 방문자 선택", () => {
  const session = {
    ...appointment, date: "2032-05-02", until: "2032-05-31", end: "10:00",
    bookingPlan: { kind: "repeat" as const, weekdays: [1, 3], excluded: ["2032-05-05"] },
  };
  const salon = { ...session, end: "11:15", bookingPlan: { kind: "slots" as const, weekdays: [1], minutes: 30 } };
  const room = { ...session, start: "15:00", end: "11:00", bookingPlan: { kind: "stay" as const } };
  const now = Date.parse("2032-05-03T09:00:00+09:00");
  it("월·수 정기 수업은 휴일을 건너뛰고 달력에 해당 회차만 표시한다", () => {
    expect(eventSchema.parse(session)).toEqual(session);
    const days = datesFor(session);
    expect(days.slice(0, 3)).toEqual(["2032-05-03", "2032-05-10", "2032-05-12"]);
    const calendar = calendarWeeks("2032-05", [session]);
    expect(calendar.flatMap((week) => week.days.filter((d) => d.titles.length).map((d) => d.date))).toEqual(days);
    expect(availability(session, {}, now).next).toBe("2032-05-10");
    expect(resolveChoice(session, { date: "2032-05-05" })).toBeUndefined();
    expect(resolveChoice(session, { date: "2032-05-04" })).toBeUndefined();
    expect(resolveChoice(session, { date: "2032-05-03" })?.until).toBe("");
    expect(resolveChoice(appointment, { date: appointment.date })).toBeUndefined();
  });
  it("시작된 시간과 영업 종료를 넘기는 시간을 새로 제안하지 않는다", () => {
    expect(timesFor(salon)).toEqual(["09:00", "09:30", "10:00", "10:30"]);
    const counts = { "2032-05-03T09:30": 4, "2032-05-03T10:00": 2 };
    expect(availability(salon, counts, now)).toMatchObject({ next: "2032-05-03T10:00", remaining: 2 });
    expect(resolveChoice(salon, { date: "2032-05-03", start: "11:00" })).toBeUndefined();
    expect(resolveChoice(salon, { date: "2032-05-03", start: "10:30" })?.end).toBe("11:00");
    expect(availability(salon, {}, Date.parse("2032-06-01"))).toMatchObject({ state: "past" });
  });
  it("숙박의 퇴실일은 점유하지 않고 숙박 중인 예약은 삭제로 해제하지 않는다", () => {
    const stay = resolveChoice(room, { date: "2032-05-03", until: "2032-05-05" })!;
    expect(usageKeys(stay)).toEqual(["2032-05-03", "2032-05-04"]);
    expect(remainingFor(room, stay, { "2032-05-04": 1 }, now)).toBe(0);
    expect(remainingFor(room, stay, { "2032-05-05": 4 }, now)).toBe(4);
    expect(mayDeleteBooking(stay, Date.parse("2032-05-05T10:59:00+09:00"))).toBe(false);
    expect(mayDeleteBooking(stay, Date.parse("2032-05-05T11:00:00+09:00"))).toBe(true);
    expect(resolveChoice(room, { date: "2032-05-30", until: "2032-06-01" })).toBeUndefined();
    expect(resolveChoice({ ...room, bookingPlan: { kind: "stay", excluded: ["2032-05-04"] } },
      { date: "2032-05-03", until: "2032-05-05" })).toBeUndefined();
  });
  it("잘못된 운영 설정, 위조한 회차와 오래된 설정을 구별한다", () => {
    for (const change of [
      { until: "" }, { until: "2034-05-02" }, { bookingCapacity: undefined }, { start: "" },
      { bookingPlan: { kind: "repeat", weekdays: [] } },
      { bookingPlan: { kind: "slots", weekdays: [1], minutes: 0 } },
      { bookingPlan: { kind: "slots", weekdays: [1], minutes: 180 } },
      { bookingPlan: { kind: "repeat", weekdays: [1], excluded: ["2032-09-01"] } },
    ]) expect(eventSchema.safeParse({ ...session, ...change }).success).toBe(false);
    expect(bookingInput.safeParse({ ...input, choice: { date: "2032-05-03", people: 1 } }).success).toBe(false);
    expect(bookingKey(session)).not.toBe(bookingKey(salon));
    const reordered = { ...session, bookingPlan: { ...session.bookingPlan, weekdays: [3, 1] } };
    expect(bookingKey(session)).toBe(bookingKey(reordered));
    const site = { draft: { schedule: [session] }, published: { schedule: [reordered] }, status: "published" } as SiteRecord;
    expect(scheduleRows(site, "booking")[0].changed).toBe(false);
  });
});
