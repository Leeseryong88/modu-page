import { describe, expect, it } from "vitest";
import { availability, bookingKey, bookingStarted } from "@/lib/booking-details";
import { bookingInput, bookingUpdate } from "@/lib/bookings";
import { blankEvent, copyEvent, offersBookings, scheduleAccess, scheduleRows } from "@/lib/schedule";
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
  it("예약을 공유 일정으로 바꾼 초안을 공개본과 다르게 표시한다", () => {
    const share = { ...appointment } as Partial<typeof appointment>;
    delete share.bookingCapacity;
    const rows = scheduleRows({
      draft: { schedule: [share] },
      published: { schedule: [appointment] },
      status: "published",
    } as SiteRecord);
    expect(rows[0].changed).toBe(true);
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
