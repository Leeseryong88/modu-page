export const visitParts = [
  "hero",
  "about",
  "projects",
  "services",
  "career",
  "schedule",
  "reviews",
  "faq",
  "contact",
] as const;
export type VisitPart = (typeof visitParts)[number];
export type VisitEvent = { view: boolean; first: boolean; phone: boolean; parts: VisitPart[] };
export type VisitDay = {
  day: string;
  visitors: number;
  views: number;
  calls: number;
  parts: Partial<Record<VisitPart, number>>;
};
export type VisitSummary = { enabled: boolean; days: VisitDay[]; inquiries: number };
const DAY = 86400000;
const KST = 9 * 3600000;
export function koreaDate(now = Date.now()) {
  return new Date(now + KST).toISOString().slice(0, 10);
}
export function koreaDayStart(now = Date.now()) {
  return new Date(koreaDate(now) + "T00:00:00+09:00").toISOString();
}

export function lastWeek(rows: VisitDay[] = [], now = Date.now()): VisitDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = koreaDate(now - (6 - i) * DAY);
    return rows.find((row) => row.day === day) ?? { day, visitors: 0, views: 0, calls: 0, parts: {} };
  });
}
export function addVisit(rows: VisitDay[], event: VisitEvent, now = Date.now()) {
  const days = lastWeek(rows, now);
  const { day, visitors, views, calls, parts } = days[6];
  const seen = { ...parts };
  for (const part of new Set(event.parts)) seen[part] = (seen[part] ?? 0) + 1;
  days[6] = {
    day,
    visitors: visitors + Number(event.first && event.view),
    views: views + Number(event.view),
    calls: calls + Number(event.phone),
    parts: seen,
  };
  return days;
}
