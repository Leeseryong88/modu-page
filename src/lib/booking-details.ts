import type { SiteEvent } from "./site-structure";

// Shared by the public site and the server. Never include a customer or a private draft.
export type Availability = {
  remaining: number;
  state: "open" | "full" | "closed" | "past";
  eventKey: string;
};
export type AvailabilityList = Record<string, Availability>;
export type BookingDate = Pick<SiteEvent, "id" | "title" | "date" | "until" | "start" | "end" | "place">;

export function bookingDate({ id, title, date, until, start, end, place }: BookingDate): BookingDate {
  return { id, title, date, until, start, end, place };
}

export function bookingTime(e: BookingDate) {
  return [e.date, e.until, e.start, e.end].join("|");
}

// Compare to the exact offer the visitor saw, even if the page was left open.
export function bookingKey(e: SiteEvent) {
  return JSON.stringify([bookingDate(e), e.bookingCapacity, e.detail]);
}

export function bookingStarted(e: BookingDate, now = Date.now()) {
  // An untimed event accepts requests throughout its first day, in Korean time.
  const deadline = e.start
    ? Date.parse(e.date + "T" + e.start + ":00+09:00")
    : Date.parse(e.date + "T00:00:00+09:00") + 86_400_000;
  return !(now < deadline);
}

export function availability(e: SiteEvent, reserved: number, now = Date.now()): Availability {
  const remaining = Math.max(0, (e.bookingCapacity ?? 0) - reserved);
  const state =
    !e.bookingCapacity || e.status !== "open"
      ? "closed"
      : bookingStarted(e, now)
        ? "past"
        : !remaining
          ? "full"
          : "open";
  return { remaining, state, eventKey: bookingKey(e) };
}
