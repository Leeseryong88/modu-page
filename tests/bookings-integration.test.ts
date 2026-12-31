import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { admin } from "@/lib/server/firebase";
import {
  bookingMenu,
  changeBooking,
  getAvailability,
  listBookings,
  submitBooking,
} from "@/lib/server/bookings";
import { changeSchedule, commitSite } from "@/lib/server/sites";
import { blankEvent } from "@/lib/schedule";
import { bookingKey } from "@/lib/booking-details";
import type { BookingInput } from "@/lib/bookings";
import { EMPTY_CONTENT, type SiteContent } from "@/lib/schema";
import { CONTENT_POLICY } from "@/lib/content-policy";

beforeAll(() => {
  if (!/^127\.0\.0\.1:8(0|1)80$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? ""))
    throw Error("Emulator only");
  process.env.FIREBASE_PROJECT_ID = "demo-woori";
  process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com";
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
  process.env.INQUIRY_RATE_LIMIT_SECRET = "local-only-" + crypto.randomUUID();
});
const paths: string[] = [];
afterEach(async () => {
  const { db } = admin();
  await Promise.all(paths.splice(0).map((path) => db.recursiveDelete(db.doc(path))));
});

async function setup(capacity = 2) {
  const { db } = admin();
  const uid = "book-" + crypto.randomUUID(),
    slug = "book-" + crypto.randomUUID().slice(0, 10),
    root = db.doc("bookingBoxes/" + uid);
  const event = {
    ...blankEvent("2040-05-07", "booking"),
    start: "15:00",
    title: "꽃다발 수업",
    bookingCapacity: capacity,
  };
  const content: SiteContent = {
    ...EMPTY_CONTENT,
    name: "작은 꽃집",
    schedule: [event],
    scheduleView: "calendar",
    schedulePurpose: "booking",
  };
  const ref = db.doc("publicSites/" + slug);
  paths.push(ref.path, root.path, "sites/" + uid);
  await ref.set({ ownerId: uid, slug, content });
  await db
    .doc("sites/" + uid)
    .set({ ownerId: uid, slug, draft: content, status: "published", published: content, revision: 1 });
  function input(i = 1): BookingInput {
    return {
      requestId: crypto.randomUUID(),
      eventId: event.id,
      eventKey: bookingKey(event),
      name: "방문자",
      phone: "010-0000-" + String(i).padStart(4, "0"),
      people: 1,
      message: "수업 신청",
      consent: true,
      website: "",
    };
  }
  return { uid, slug, root, event, content, ref, input };
}
describe("예약 정원과 접수 처리", () => {
  it("마지막 한 자리에 세 명이 동시에 신청해도 접수는 한 번만 성공한다", async () => {
    const { uid, slug, input, event } = await setup(1);
    const results = await Promise.allSettled([1, 2, 3].map((i) => submitBooking(slug, input(i))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await listBookings(uid, {})).stats).toEqual({ pending: 1, confirmed: 0, cancelled: 0 });
    expect((await getAvailability(slug))[event.id]).toMatchObject({ remaining: 0, state: "full" });
  });
  it("응답 유실로 같은 요청을 재시도해도 이중 차감하지 않는다", async () => {
    const { slug, uid, input, event } = await setup(5);
    const first = { ...input(), people: 2 };
    const [a, b] = await Promise.all([submitBooking(slug, first), submitBooking(slug, first)]);
    expect(a).toEqual(b);
    await expect(submitBooking(slug, { ...first, name: "다른 신청자" })).rejects.toMatchObject({
      status: 409,
    });
    await expect(submitBooking(slug, { ...input(), phone: "+82 10 0000 0001" })).rejects.toMatchObject({
      status: 409,
    });
    expect((await listBookings(uid, {})).seats[event.id]).toBe(2);
  });
  it("다른 계정은 신청과 메모를 볼 수 없고 확정·취소도 할 수 없다", async () => {
    const { slug, uid, input, event, ref } = await setup();
    const first = input();
    await submitBooking(slug, first);
    const confirm = {
      action: "update" as const,
      id: first.requestId,
      revision: 1,
      status: "confirmed" as const,
      note: "소유자만 보는 메모",
    };
    const other = "other-" + crypto.randomUUID();
    await expect(changeBooking(other, confirm)).rejects.toMatchObject({ status: 404 });
    expect((await listBookings(other, {})).items).toHaveLength(0);
    await changeBooking(uid, confirm);
    await expect(changeBooking(uid, confirm)).rejects.toMatchObject({ status: 409 });
    const list = await listBookings(uid, { status: "confirmed" });
    expect(list.items[0]).toMatchObject({ note: confirm.note, status: "confirmed", revision: 2 });
    expect(list.items[0]).not.toHaveProperty("digest");
    for (const value of [(await ref.get()).data(), await getAvailability(slug)]) {
      const json = JSON.stringify(value);
      for (const field of [first.name, first.phone, first.message, confirm.note])
        expect(json).not.toContain(field);
    }
    expect(list.seats[event.id]).toBe(1);
    await expect(changeBooking(uid, { action: "delete", id: confirm.id, revision: 2 })).rejects.toMatchObject(
      { status: 400 },
    );
  });
  it("취소 시 인원을 한 번만 반환하고 재신청을 허용한다", async () => {
    const { uid, slug, input, event } = await setup();
    const first = { ...input(), people: 2 };
    await submitBooking(slug, first);
    const cancel = {
      action: "update" as const,
      id: first.requestId,
      revision: 1,
      status: "cancelled" as const,
      note: "",
    };
    await changeBooking(uid, cancel);
    await expect(submitBooking(slug, first)).rejects.toMatchObject({ status: 409 });
    await expect(changeBooking(uid, { ...cancel, revision: 2, status: "confirmed" })).rejects.toMatchObject({
      status: 400,
    });
    expect((await getAvailability(slug))[event.id]).toMatchObject({ remaining: 2 });
    await submitBooking(slug, input());
    await changeBooking(uid, { ...cancel, revision: 2, note: "취소 사유" });
    await changeBooking(uid, { action: "delete", id: cancel.id, revision: 3 });
    expect((await getAvailability(slug))[event.id].remaining).toBe(1);
    expect((await listBookings(uid, {})).stats).toEqual({ pending: 1, cancelled: 0, confirmed: 0 });
  });
  it("공개 일정의 일시 변경과 초과 인원, 비공개, 마감, 공유 일정과 만료를 차단한다", async () => {
    const { slug, ref, event, input } = await setup();
    await expect(submitBooking(slug, { ...input(), people: 3 })).rejects.toMatchObject({ status: 409 });
    const { bookingCapacity, ...share } = event;
    expect(bookingCapacity).toBe(2);
    for (const candidate of [
      { ...event, start: "16:00" },
      { ...event, status: "closed" },
      { ...event, status: "notice" },
      share,
      { ...event, date: "2001-02-01" },
    ]) {
      await ref.update({ "content.schedule": [candidate] });
      await expect(submitBooking(slug, input())).rejects.toMatchObject({ status: 409 });
    }
    await ref.update({ "content.schedule": [event], accessUntil: 1 });
    await expect(submitBooking(slug, input())).rejects.toMatchObject({ status: 404 });
    await ref.delete();
    await expect(submitBooking(slug, input())).rejects.toMatchObject({ status: 404 });
  });
  it("일정 수정과 전체 편집기 모두 이미 받은 예약을 초과해 정원을 줄이거나 시간을 바꾸지 않는다", async () => {
    const { uid, slug, content, input, event } = await setup();
    await submitBooking(slug, { ...input(), people: 2 });
    for (const entry of [
      { ...event, start: "10:00" },
      { ...event, bookingCapacity: 1 },
    ]) {
      await expect(
        changeSchedule(uid, { action: "save", revision: 1, publish: true, entry, rights: CONTENT_POLICY }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        commitSite(uid, { ...content, schedule: [entry] }, 1, {
          publishSlug: slug,
          rights: CONTENT_POLICY,
          publishAsIs: true,
        }),
      ).rejects.toMatchObject({ status: 400 });
    }
    await changeSchedule(uid, {
      action: "save",
      revision: 1,
      publish: true,
      entry: { ...event, bookingCapacity: 3 },
      rights: CONTENT_POLICY,
    });
    expect((await getAvailability(slug))[event.id].remaining).toBe(1);
  });
  it("접수 이력이 있으면 홈페이지를 내리거나 삭제해도 소유자가 신청자를 확인할 수 있다", async () => {
    const { uid, slug, input, ref } = await setup();
    expect(await bookingMenu(uid)).toEqual({ enabled: true, pending: 0 });
    await submitBooking(slug, input());
    await Promise.all([
      ref.delete(),
      admin()
        .db.doc("sites/" + uid)
        .delete(),
    ]);
    expect(await bookingMenu(uid)).toEqual({ enabled: true, pending: 1 });
    expect((await listBookings(uid, {})).items).toHaveLength(1);
  });
  it("전체, 상태별, 일정별 접수를 20개씩 중복 없이 보여준다", async () => {
    const { uid, slug, input, event } = await setup(30);
    for (let i = 1; i <= 21; i++) await submitBooking(slug, input(i));
    for (const filter of [{}, { status: "pending" as const }, { eventId: event.id }]) {
      const page = await listBookings(uid, filter);
      expect(page.items.length).toBe(20);
      const more = await listBookings(uid, { ...filter, cursor: page.cursor! });
      expect(more.items.length).toBe(1);
      expect(new Set([...page.items, ...more.items].map((i) => i.id)).size).toBe(21);
      expect(more.cursor).toBeNull();
    }
  }, 60000);
});

describe("회차와 숙박 예약", () => {
  async function flexible(kind: "repeat" | "slots" | "stay") {
    const ctx = await setup(4);
    const weekdays = [0, 1, 2, 3, 4, 5, 6];
    const bookingPlan = kind === "stay" ? { kind } : kind === "slots" ?
      { kind, weekdays, minutes: 30 } : { kind, weekdays, excluded: ["2040-05-09"] };
    const event = { ...ctx.event, until: "2040-05-15", end: kind === "stay" ? "11:00" : "17:00", bookingPlan };
    await ctx.ref.update({ "content.schedule": [event] });
    const content = { ...ctx.content, schedule: [event] };
    await admin().db.doc("sites/" + ctx.uid).update({ draft: content, published: content });
    const apply = (choice: BookingInput["choice"], guest = 1, people = 1) =>
      ({ ...ctx.input(guest), eventKey: bookingKey(event), choice, people });
    return { ...ctx, event, apply };
  }
  it("정기 수업의 회차별 정원과 휴무일, 예약이 있는 날짜의 변경을 검사한다", async () => {
    const { uid, slug, apply, event } = await flexible("repeat");
    await submitBooking(slug, apply({ date: event.date }, 1, 4));
    await expect(submitBooking(slug, apply({ date: event.date }, 2))).rejects.toMatchObject({ status: 409 });
    await submitBooking(slug, apply({ date: "2040-05-08" }));
    await expect(submitBooking(slug, apply({ date: "2040-05-09" }))).rejects.toMatchObject({ status: 409 });
    await expect(submitBooking(slug, apply(undefined))).rejects.toMatchObject({ status: 409 });
    await expect(changeSchedule(uid, { action: "save", revision: 1, publish: true,
      entry: { ...event, date: "2040-05-08" }, rights: CONTENT_POLICY })).rejects.toMatchObject({ status: 400 });
    await changeSchedule(uid, { action: "save", revision: 1, publish: true,
      entry: { ...event, until: "2040-06-30" }, rights: CONTENT_POLICY });
    expect((await getAvailability(slug))[event.id].taken).toEqual({ [event.date]: 4, "2040-05-08": 1 });
  });
  it("한 객실의 겹치는 숙박은 한 팀만 접수하며 퇴실일 입실, 취소 후 재신청을 허용한다", async () => {
    const { uid, slug, event, apply } = await flexible("stay");
    const requests = [apply({ date: event.date, until: "2040-05-10" }, 1, 2),
      apply({ date: "2040-05-08", until: "2040-05-10" }, 2, 3)];
    const results = await Promise.allSettled(requests.map((r) => submitBooking(slug, r)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const reserved = (await listBookings(uid, {})).items[0];
    expect(reserved.event.until).toBe("2040-05-10");
    expect((await getAvailability(slug))[event.id].taken?.["2040-05-09"]).toBe(1);
    await submitBooking(slug, apply({ date: "2040-05-10", until: "2040-05-11" }));
    await changeBooking(uid, { id: reserved.id, revision: 1, action: "update", status: "cancelled", note: "" });
    expect((await getAvailability(slug))[event.id].taken).toEqual({ "2040-05-10": 1 });
    await submitBooking(slug, apply({ date: event.date, until: "2040-05-10" }, 3));
  });
  it("시간대별 잔여 인원과 재시도, 마감, 정해진 간격 이외의 요청을 검사한다", async () => {
    const { uid, slug, event, apply } = await flexible("slots");
    const choice = { date: event.date, start: "15:30" };
    const first = apply(choice, 1, 2);
    await submitBooking(slug, first);
    await submitBooking(slug, first);
    await expect(submitBooking(slug, apply(choice, 1))).rejects.toMatchObject({ status: 409 });
    await expect(submitBooking(slug, apply(choice, 2, 3))).rejects.toMatchObject({ status: 409 });
    await submitBooking(slug, apply({ ...choice, start: "16:00" }, 1, 4));
    for (const start of ["15:10", "17:00", "14:30"])
      await expect(submitBooking(slug, apply({ ...choice, start }))).rejects.toMatchObject({ status: 409 });
    const page = await listBookings(uid, { eventId: event.id });
    expect(page.items.map((i) => i.event.end).sort()).toEqual(["16:00", "16:30"]);
    expect(page.seats[event.id]).toEqual({ "2040-05-07T15:30": 2, "2040-05-07T16:00": 4 });
    await changeBooking(uid, { id: first.requestId, revision: 1, action: "update", status: "confirmed", note: "" });
    await changeBooking(uid, { id: first.requestId, revision: 2, action: "update", status: "cancelled", note: "" });
    expect((await getAvailability(slug))[event.id].taken).toEqual({ "2040-05-07T16:00": 4 });
    await submitBooking(slug, apply(choice, 1, 4));
  });
});
