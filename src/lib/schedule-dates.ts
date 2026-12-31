import type { SiteEvent } from "./site-structure";
export const statuses = { open: "모집 중", closed: "마감", notice: "안내" };
export const dayInKorea = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
export function dateLabel(e: Pick<SiteEvent, "date" | "until">) {
  return e.date.replaceAll("-", ".") + (e.until && e.until !== e.date ? " – " + e.until.replaceAll("-", ".") : "");
}
export function byDate(a: SiteEvent, b: SiteEvent) {
  return (a.date + a.start).localeCompare(b.date + b.start);
}
export function includesDate(e: SiteEvent, date: string) {
  return e.date <= date && (e.until || e.date) >= date;
}

export function eventPurpose(entry: SiteEvent) {
  // A paused or closed booking still has a capacity. Its status alone is ambiguous.
  return entry.bookingCapacity === undefined ? "share" : "booking";
}

export function scheduleLink(base: string, entries: SiteEvent[] = [], purpose?: "share" | "booking") {
  if (purpose && entries.length) {
    if (!entries.some((e) => eventPurpose(e) === purpose)) return undefined;
    if (entries.some((e) => eventPurpose(e) !== purpose)) return base + "?schedule=" + purpose + "#schedule";
  }
  return base + "#schedule";
}
