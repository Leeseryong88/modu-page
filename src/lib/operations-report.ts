import { koreaDate } from "./visit-stats";

export const DAY = 86400000;
export const reportColumns = {
  net: "순매출", gross: "승인액", refunds: "환불 지급액", orders: "결제 건수", refundCount: "환불 건수",
  firstPaid: "첫 결제자", accounts: "가입", published: "첫 공개", trials: "체험 시작",
  mature: "체험 30일 도달", converted: "도달자 중 유료 전환", stopped: "해지·무료 종료", failed: "결제 미승인",
  createdSite: "가입자 중 제작", launched: "가입자 중 공개", subscribed: "가입자 중 결제",
} as const;
export type Metric = keyof typeof reportColumns;
export type ReportDay = { day: string } & Record<Metric, number>;
export function emptyDay(day: string): ReportDay {
  return { day, net: 0, gross: 0, refunds: 0, orders: 0, refundCount: 0, firstPaid: 0, accounts: 0,
    published: 0, trials: 0, mature: 0, converted: 0, stopped: 0, failed: 0, createdSite: 0, launched: 0, subscribed: 0 };
}

export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day) + offset * DAY).toISOString().slice(0, 10);
}
export function periodDays(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
}

export function reportPeriod(series: ReportDay[], from: string, to: string) {
  const length = periodDays(from, to);
  if (!(length >= 1 && length <= 366)) return null;
  const byDay = new Map(series.map(row => [row.day, row]));
  const previous = emptyDay(shiftDay(from, -length));
  const sum = emptyDay(from);
  const days: ReportDay[] = [];
  for (let i = -length; i < length; i++) {
    const key = shiftDay(from, i);
    const row = byDay.get(key) ?? emptyDay(key);
    const target = i < 0 ? previous : sum;
    for (const metric of Object.keys(reportColumns) as Metric[]) target[metric] += row[metric];
    if (i >= 0) days.push(row);
  }
  return { sum, previous, days };
}

export const conversionRate = ({ mature, converted }: ReportDay) =>
  mature ? Math.round(1000 * converted / mature) / 10 : null;

export function exportReport(days: ReportDay[]) {
  const metrics = Object.keys(reportColumns) as Metric[];
  const lines = [
    ["날짜(한국 시간)", ...Object.values(reportColumns), "전환율(%)"],
    ...days.map(row => [row.day, ...metrics.map(k => row[k]), conversionRate(row) ?? ""]),
  ];
  return "\ufeff" + lines.map(row => row.join(",")).join("\r\n");
}

export function datePreset(key: string, now: number) {
  const to = koreaDate(now);
  const first = to.slice(0, 7) + "-01";
  if (key === "month") return { from: first, to };
  if (key === "last") {
    const end = shiftDay(first, -1);
    return { from: end.slice(0, 7) + "-01", to: end };
  }
  return { from: shiftDay(to, 1 - Number(key)), to };
}
