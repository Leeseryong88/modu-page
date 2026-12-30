import "server-only";
import { FieldPath, type DocumentData, type Transaction } from "firebase-admin/firestore";
import {
  availability,
  bookingDate,
  bookingKey,
  bookingStarted,
  bookingTime,
  type AvailabilityList,
} from "@/lib/booking-details";
import type {
  Booking,
  BookingChange,
  BookingFilter,
  BookingInput,
  BookingMenu,
  BookingPage,
  BookingStats,
} from "@/lib/bookings";
import { hasSchedule, offersBookings } from "@/lib/schedule";
import type { SiteContent, SiteRecord } from "@/lib/schema";
import type { SiteEvent } from "@/lib/site-structure";
import { admin, AppError } from "./firebase";
import { inquiryHash } from "./inquiries";
import { getPublicSite } from "./public-site";

// The public document contains only the owner's offer. Guest data, notes and
// counters live in a separate owner namespace, also after unpublishing.
type Stored = Booking & {
  digest: string;
  claim: string;
  consentAt: string;
  consentVersion: string;
  statusAt: string;
  eventAt: string;
};
type Box = {
  stats: BookingStats;
  slots: Record<string, { people: number; time: string }>;
  day?: string;
  count?: number;
};

function readBox(data?: DocumentData): Box {
  return data ? (data as Box) : { stats: { pending: 0, confirmed: 0, cancelled: 0 }, slots: {} };
}
function ownerRecord(data: Stored): Booking {
  const { id, event, name, phone, message, people, status, note, revision, createdAt, updatedAt } = data;
  return { id, event, name, phone, message, people, status, note, revision, createdAt, updatedAt };
}
function collection(uid: string) {
  return admin().db.collection("bookingBoxes").doc(uid);
}

export async function bookingMenu(uid: string): Promise<BookingMenu> {
  const [siteSnap, summary] = await admin().db.getAll(admin().db.doc("sites/" + uid), collection(uid), {
    fieldMask: [
      "draft.navigation",
      "draft.schedule",
      "draft.scheduleView",
      "draft.schedulePurpose",
      "published.navigation",
      "published.schedule",
      "published.scheduleView",
      "published.schedulePurpose",
      "status",
      "stats",
    ],
  });
  const site = siteSnap.data() as SiteRecord | undefined;
  const { stats } = readBox(summary.data());
  return {
    enabled: !!(
      stats.pending ||
      stats.confirmed ||
      stats.cancelled ||
      (site &&
        (offersBookings(site.draft) || (site.status === "published" && offersBookings(site.published))))
    ),
    pending: stats.pending,
  };
}

// Check both the one-event update and publication of a whole draft. Reading
// the same counter in this transaction serializes a last-seat race with edits.
export async function validateBookingEdits(
  tx: Transaction,
  uid: string,
  events: SiteEvent[],
  previous?: SiteContent | null,
) {
  if (!events.some((e) => e.bookingCapacity) && !previous?.schedule?.some((e) => e.bookingCapacity)) return;
  const box = readBox((await tx.get(collection(uid))).data());
  for (const event of events) {
    const active = box.slots[event.id];
    if (!active) continue;
    if (active.time !== bookingTime(event) || !event.bookingCapacity)
      throw new AppError(
        400,
        "신청자가 있는 일정은 날짜나 용도를 바꿀 수 없어요. 예약 관리에서 신청을 확인하거나 새 일정을 만들어 주세요.",
      );
    if (event.bookingCapacity < active.people)
      throw new AppError(400, "이미 신청한 " + active.people + "명보다 정원을 줄일 수 없어요.");
  }
}

export async function getAvailability(slug: string): Promise<AvailabilityList> {
  const site = await getPublicSite(slug);
  if (!site || !hasSchedule(site.content)) throw new AppError(404, "공개 중인 일정을 찾지 못했어요.");
  const events = site.content.schedule?.filter((e) => !!e.bookingCapacity) ?? [];
  if (!events.length) return {};
  const { slots } = readBox((await collection(site.ownerId).get()).data());
  return Object.fromEntries(events.map((e) => [e.id, availability(e, slots[e.id]?.people ?? 0)]));
}

export async function submitBooking(slug: string, input: BookingInput) {
  const { db } = admin();
  const phone = input.phone.replace(/[^\d+]/g, "").replace(/^\+82/, "0");
  const digest = inquiryHash(
    "booking-request:" +
      JSON.stringify([input.eventId, input.eventKey, input.name, phone, input.people, input.message]),
  );
  return db.runTransaction(async (tx) => {
    const site = await getPublicSite(slug, tx);
    if (!site || !hasSchedule(site.content)) throw new AppError(404, "예약을 받고 있는 홈페이지가 아니에요.");
    const root = collection(site.ownerId);
    const request = root.collection("reservations").doc(input.requestId);
    const key = inquiryHash("booking-phone:" + site.ownerId + ":" + phone);
    const claim = root.collection("claims").doc(inquiryHash(key + ":" + input.eventId));
    const sender = root.collection("senders").doc(key);
    const [existing, summary, claimed, sent] = await tx.getAll(request, root, claim, sender);
    if (existing.exists) {
      if (existing.get("digest") !== digest)
        throw new AppError(409, "이미 처리된 요청이에요. 접수 내역을 확인해 주세요.");
      if (existing.get("status") === "cancelled") throw new AppError(409, "이미 취소된 신청이에요.");
      return { received: true, id: input.requestId };
    }
    const event = site.content.schedule?.find((e) => e.id === input.eventId);
    if (!event?.bookingCapacity || bookingKey(event) !== input.eventKey)
      throw new AppError(409, "예약 일정이 변경됐어요. 새로고침 후 다시 확인해 주세요.");
    const now = Date.now(),
      iso = new Date(now).toISOString(),
      day = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
    const box = readBox(summary.data());
    const previous = box.slots[event.id]?.people ?? 0;
    const slot = availability(event, previous, now);
    if (slot.state !== "open") throw new AppError(409, "예약 접수가 마감됐어요. 다른 일정을 선택해 주세요.");
    if (input.people > slot.remaining)
      throw new AppError(409, "남은 자리는 " + slot.remaining + "명이에요. 인원을 확인해 주세요.");
    if (claimed.exists)
      throw new AppError(409, "같은 일정에 중복 신청할 수 없어요. 변경은 운영자에게 문의해 주세요.");
    const quota = sent.data();
    const count = quota && now - quota.start < 3600000 ? quota.count : 0;
    if (count >= 6 || (box.day === day && (box.count ?? 0) >= 300))
      throw new AppError(429, "접수 요청이 많아요. 잠시 후 다시 시도해 주세요.");
    const record: Stored = {
      id: request.id,
      event: bookingDate(event),
      people: input.people,
      name: input.name,
      phone: input.phone,
      message: input.message,
      createdAt: iso,
      updatedAt: iso,
      revision: 1,
      status: "pending",
      note: "",
      consentAt: iso,
      consentVersion: "booking-v1",
      digest,
      claim: claim.id,
      statusAt: "pending|" + iso,
      eventAt: event.id + "|" + iso,
    };
    box.stats.pending++;
    box.count = box.day === day ? (box.count ?? 0) + 1 : 1;
    box.day = day;
    box.slots[event.id] = { people: previous + input.people, time: bookingTime(event) };
    tx.create(request, record);
    tx.create(claim, { id: request.id });
    tx.set(sender, { start: count ? quota!.start : now, count: count + 1 });
    tx.set(root, box);
    return { received: true, id: request.id };
  });
}

export async function listBookings(uid: string, filter: BookingFilter): Promise<BookingPage> {
  const root = collection(uid);
  // Prefix keys keep paging stable without requiring extra production indexes.
  const field = filter.eventId ? "eventAt" : filter.status ? "statusAt" : "createdAt";
  const prefix = filter.eventId || filter.status;
  let query = root.collection("reservations").orderBy(field, "desc").orderBy(FieldPath.documentId(), "desc");
  if (prefix) query = query.where(field, ">=", prefix + "|").where(field, "<", prefix + "~");
  if (filter.cursor) {
    const [date, id, ...rest] = filter.cursor.split("|");
    if (
      rest.length ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(date) ||
      !/^[0-9a-f-]{36}$/i.test(id ?? "")
    )
      throw new AppError(400, "신청 목록을 새로고침해 주세요.");
    query = query.startAfter(prefix ? prefix + "|" + date : date, id);
  }
  const [summary, docs] = await Promise.all([root.get(), query.limit(21).get()]);
  const { stats, slots } = readBox(summary.data());
  const items = docs.docs.slice(0, 20).map((doc) => ownerRecord(doc.data() as Stored));
  const last = items.at(-1);
  return {
    items,
    stats,
    seats: Object.fromEntries(Object.entries(slots).map(([id, value]) => [id, value.people])),
    cursor: docs.size > 20 && last ? last.createdAt + "|" + last.id : null,
  };
}

export async function changeBooking(uid: string, change: BookingChange) {
  const root = collection(uid);
  const row = root.collection("reservations").doc(change.id);
  return admin().db.runTransaction(async (tx) => {
    const [record, summary] = await tx.getAll(row, root);
    if (!record.exists) throw new AppError(404, "예약 신청을 찾지 못했어요.");
    const current = record.data() as Stored;
    if (current.revision !== change.revision)
      throw new AppError(409, "다른 창에서 변경된 예약이에요. 목록을 새로고침해 주세요.");
    const box = readBox(summary.data());
    const deleting = change.action === "delete";
    if (deleting && current.status !== "cancelled" && !bookingStarted(current.event))
      throw new AppError(400, "진행 중인 예약은 취소한 뒤 삭제해 주세요.");
    if (
      !deleting &&
      change.status !== current.status &&
      !(current.status === "pending" && change.status === "confirmed") &&
      change.status !== "cancelled"
    )
      throw new AppError(400, "예약 상태를 되돌릴 수 없어요.");
    // A pending booking already occupies its places. Confirmation never
    // claims them twice and editing a cancellation never releases them twice.
    if ((deleting || change.status === "cancelled") && current.status !== "cancelled") {
      const slot = box.slots[current.event.id];
      if (!slot || slot.people < current.people) throw new AppError(409, "예약 인원을 확인해 주세요.");
      slot.people -= current.people;
      if (!slot.people) delete box.slots[current.event.id];
      tx.delete(root.collection("claims").doc(current.claim));
    }
    box.stats[current.status]--;
    if (deleting) tx.delete(row);
    else {
      box.stats[change.status]++;
      tx.update(row, {
        status: change.status,
        note: change.note,
        statusAt: change.status + "|" + current.createdAt,
        revision: current.revision + 1,
        updatedAt: new Date().toISOString(),
      });
    }
    tx.set(root, box);
    return { saved: true };
  });
}
