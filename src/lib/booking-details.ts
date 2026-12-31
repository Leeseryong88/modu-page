import type { SiteEvent } from "./site-structure";
import type { BookingInput } from "./bookings";
import { addMinutes, datesFor, dayRange, onSchedule, planKey, plusDays, timesFor, type BookingMode } from "./booking-plan";
import { dayInKorea } from "./schedule-dates";

// A flexible offer uses one key per date, time slot, or occupied night.
// Neither the public snapshot nor the availability response contains guest records.
export type Usage = Record<string, number>;
export type SeatCounts = Record<string, number | Usage>;
export type Availability = {
  remaining: number;
  state: "open" | "full" | "closed" | "past";
  eventKey: string;
  taken?: Usage;
  next?: string;
};
export type AvailabilityList = Record<string, Availability>;
export type BookingDate = Pick<SiteEvent, "id" | "title" | "date" | "until" | "start" | "end" | "place"> & {
  mode?: BookingMode;
};
export type Choice = NonNullable<BookingInput["choice"]>;

export function bookingDate({ id, title, date, until, start, end, place }: BookingDate): BookingDate {
  return { id, title, date, until, start, end, place };
}

export function bookingTime(e: SiteEvent) {
  const plan = e.bookingPlan;
  if (plan) return [plan.kind, e.start, e.end, plan.kind === "slots" ? plan.minutes : ""].join("|");
  return [e.date, e.until, e.start, e.end].join("|");
}

// Keep the original key for single events. Firestore can reorder object fields.
export function bookingKey(e: SiteEvent) {
  const p = e.bookingPlan;
  const original = [bookingDate(e), e.bookingCapacity, e.detail];
  return JSON.stringify(p ? [...original, planKey(p)] : original);
}

export function bookingStarted(e: Pick<BookingDate,"start" | "date">, now = Date.now()) {
  const deadline = e.start
    ? Date.parse(e.date + "T" + e.start + ":00+09:00")
    : Date.parse(e.date + "T00:00:00+09:00") + 86_400_000;
  return !(now < deadline);
}

export function mayDeleteBooking(event: BookingDate, now = Date.now()) {
  return event.mode === "stay"
    ? bookingStarted({ date: event.until, start: event.end }, now)
    : bookingStarted(event, now);
}

export function usageKeys(event: BookingDate) {
  if (event.mode === "stay") return dayRange(event.date, plusDays(event.until, -1));
  if (event.mode === "slots") return [event.date + "T" + event.start];
  return event.mode === "repeat" ? [event.date] : [];
}

// Resolve all times from the offer on the server. Visitors only select a valid occurrence.
export function resolveChoice(e: SiteEvent, choice?: Choice): BookingDate | undefined {
  const p = e.bookingPlan;
  if (!p) return choice ? undefined : bookingDate(e);
  if (!choice || !onSchedule(e, choice.date)) return;
  const selected = { ...bookingDate(e), mode: p.kind, date: choice.date, until: "" };
  if (p.kind === "stay") {
    if (choice.start || !choice.until || choice.until <= choice.date || choice.until > e.until) return;
    selected.until = choice.until;
    if (!usageKeys(selected).every((night) => onSchedule(e, night))) return;
  } else if (p.kind === "slots") {
    if (choice.until || !choice.start || !timesFor(e).includes(choice.start)) return;
    selected.start = choice.start;
    selected.end = addMinutes(choice.start, p.minutes);
  } else if (choice.start || choice.until) return;
  return selected;
}

export function remainingFor(e: SiteEvent, selected: BookingDate, taken: Usage, now = Date.now()) {
  if (!e.bookingCapacity || e.status !== "open" || bookingStarted(selected, now)) return 0;
  const used = Math.max(0, ...usageKeys(selected).map((key) => taken[key] ?? 0));
  return e.bookingPlan?.kind === "stay" && used ? 0 : Math.max(0, e.bookingCapacity - used);
}

export function validUsage(e: SiteEvent, taken: Usage) {
  const times = timesFor(e);
  return Object.entries(taken).every(([key, count]) => {
    const [date, time] = key.split("T");
    return !!e.bookingCapacity && count <= e.bookingCapacity && onSchedule(e, date) &&
      (e.bookingPlan?.kind !== "slots" || times.includes(time));
  });
}

export function availability(e: SiteEvent, reserved: number | Usage, now = Date.now()): Availability {
  const eventKey = bookingKey(e);
  const closed = !e.bookingCapacity || e.status !== "open";
  if (!e.bookingPlan) {
    const remaining = Math.max(0, (e.bookingCapacity ?? 0) - (typeof reserved === "number" ? reserved : 0));
    const state = closed ? "closed" : bookingStarted(e, now) ? "past" : !remaining ? "full" : "open";
    return { remaining, state, eventKey };
  }
  const counts = typeof reserved === "number" ? {} : reserved;
  const stay = e.bookingPlan.kind === "stay";
  const taken = stay ? Object.fromEntries(Object.keys(counts).map((key) => [key, 1])) : counts;
  const today = dayInKorea(now);
  const times = timesFor(e);
  let future = false;
  if (!closed) {
    for (const date of datesFor(e)) {
      if (date < today) continue;
      for (const start of times) {
        if (date === today && bookingStarted({ date, start }, now)) continue;
        future = true;
        const next = e.bookingPlan.kind === "slots" ? date + "T" + start : date;
        const used = taken[next] ?? 0;
        if (stay ? !used : used < e.bookingCapacity!) {
          return { eventKey, state: "open", remaining: e.bookingCapacity! - used, taken, next };
        }
      }
    }
  }
  return { eventKey, state: closed ? "closed" : future ? "full" : "past", remaining: 0, taken };
}
