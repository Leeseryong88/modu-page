import type { SiteEvent } from "./site-structure";
import { dayRange, onSchedule } from "./booking-plan";
import { byDate } from "./schedule-dates";

type Segment = { event: SiteEvent; column: number; width: number; lane: number; before: boolean; after: boolean };

const visibleRows = 3;

// Prioritize spans, keeping each bar on its original row while it continues.
// An event hidden on a busy day can still appear on the following day.
export function calendarWeeks(month: string, events: SiteEvent[]) {
  const first = new Date(month + "-01T00:00:00Z");
  const offset = first.getUTCDay();
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const date = (n: number) => month + "-" + String(n).padStart(2, "0");
  // A rule occupies just one calendar row per operating day, even for many time slots.
  const dates = dayRange(date(1), date(length));
  const ordered = events.flatMap((event) => event.bookingPlan
    ? dates.filter((d) => onSchedule(event, d)).map((d) => ({
        ...event, date: d, until: "", start: event.bookingPlan?.kind === "repeat" ? event.start : "",
      }))
    : [event]).sort((a, b) => {
    const multi = (e: SiteEvent) => Number(e.until > e.date);
    return multi(b) - multi(a) || byDate(a, b) || b.until.localeCompare(a.until);
  });
  return Array.from({ length: Math.ceil((offset + length) / 7) }, (_, week) => {
    const start = week * 7 + 1 - offset;
    const low = date(Math.max(1, start));
    const high = date(Math.min(length, start + 6));
    const days = Array.from({ length: 7 }, (_, column) => {
      const n = start + column;
      return { date: n > 0 && n <= length ? date(n) : "", titles: [] as string[], more: 0 };
    });
    const segments: Segment[] = [];
    const lanes = Array<number>(visibleRows).fill(0);
    for (const event of ordered) {
      const end = event.until || event.date;
      if (end < low || event.date > high) continue;
      let bar: Segment | undefined;
      for (const [column, day] of days.entries()) {
        if (!day.date || day.date < event.date || day.date > end) continue;
        day.titles.push(event.title);
        const bit = 1 << column;
        const lane = bar && !(lanes[bar.lane] & bit) ? bar.lane : lanes.findIndex((used) => !(used & bit));
        if (lane < 0) {
          day.more++;
          bar = undefined;
          continue;
        }
        lanes[lane] |= bit;
        if (!bar || bar.lane !== lane) {
          bar = { event, column, width: 0, lane, before: event.date < day.date, after: false };
          segments.push(bar);
        }
        bar.width++;
        bar.after = end > day.date;
      }
    }
    return { days, segments, rows: visibleRows };
  });
}
