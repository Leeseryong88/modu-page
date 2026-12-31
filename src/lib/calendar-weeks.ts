import type { SiteEvent } from "./site-structure";
import { byDate } from "./schedule-dates";

type Segment = { event: SiteEvent; column: number; width: number; lane: number; before: boolean; after: boolean };

// Place longer, continuing events first. A lane is reserved across the whole
// visible segment, even when another event ends in the middle of the week.
export function calendarWeeks(month: string, events: SiteEvent[]) {
  const first = new Date(month + "-01T00:00:00Z");
  const offset = first.getUTCDay();
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const date = (n: number) => month + "-" + String(n).padStart(2, "0");
  const ordered = [...events].sort((a, b) => {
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
    const lanes = [0, 0];
    for (const event of ordered) {
      const end = event.until || event.date;
      if (end < low || event.date > high) continue;
      const column = Number((event.date < low ? low : event.date).slice(-2)) - start;
      const width = Number((end > high ? high : end).slice(-2)) - start - column + 1;
      const mask = ((1 << width) - 1) << column;
      const lane = lanes.findIndex((used) => !(used & mask));
      for (const day of days.slice(column, column + width)) {
        day.titles.push(event.title);
        if (lane < 0) day.more++;
      }
      if (lane < 0) continue;
      lanes[lane] |= mask;
      segments.push({ event, column, width, lane, before: event.date < low, after: end > high });
    }
    return { days, segments, rows: lanes[1] ? 2 : 1 };
  });
}
