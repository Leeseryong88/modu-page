import { it, expect } from "vitest";
import { access, monthAfter, refundAmount, PRICE, POLICY } from "@/lib/subscription";
import { DAY, datePreset, reportPeriod, conversionRate, exportReport } from "@/lib/operations-report";
import { collectReport, type AccountActivity } from "@/lib/server/operations-metrics";
import { periodInput, periodIssue, periodTime } from "@/lib/access-period";

const at = Date.parse("2028-03-01T00:00:01+09:00");
const start = at - 60 * DAY;
const due = at + 6 * DAY;
const member: AccountActivity = {
  created: start, login: at, policy: POLICY,
  sub: { plan: "paid", start, end: due, trialAt: start, renew: true, version: 1 },
  consent: { mode: "live", due, monthlyKRW: PRICE, policy: POLICY, checkAt: due },
};

it("승인·환불을 한국 날짜로 나누고 첫 결제는 조회 순서와 무관하게 한 번만 센다", () => {
  const report = collectReport(at);
  report.order("member", at, PRICE);
  report.order("member", at - 2000, 19800);
  report.event({ at, action: "환불 승인", refund: { status: "approved", amount: 19800 } });
  report.event({ at, action: "환불 지급 확인", refund: { status: "settled", amount: 19800 } });
  const { series } = report.finish();
  const result = reportPeriod(series, "2028-03-01", "2028-03-01")!;
  expect(result.sum).toMatchObject({ gross: PRICE, net: -9900, refunds: 19800, firstPaid: 0 });
  expect(result.previous).toMatchObject({ net: 19800, firstPaid: 1, day: "2028-02-29" });
  expect(exportReport(result.days)).toContain("2028-03-01,-9900,9900,19800");
  expect(datePreset("last", at)).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  expect(reportPeriod(series, "2028-02-01", "2028-01-01")).toBeNull();
  expect(reportPeriod(series, "2027-01-01", "2028-01-02")).toBeNull();
});

it("전환율은 30일을 채운 체험 회원을 기준으로 해지자와 재결제를 처리한다", () => {
  const report = collectReport(at);
  report.order("paid", at - DAY, PRICE);
  report.order("paid", at, PRICE);
  report.account("paid", member);
  report.account("cancelled", { created: start, sub: { trialAt: start, version: 2, cancelledAt: start + DAY } });
  report.account("new", { created: at, sub: { trialAt: at, version: 1 } });
  const { series } = report.finish();
  const { sum } = reportPeriod(series, "2028-01-01", "2028-03-01")!;
  expect(sum).toMatchObject({ mature: 2, converted: 1, orders: 2, trials: 3 });
  expect(conversionRate(sum)).toBe(50);
  expect(conversionRate(reportPeriod(series, "2028-03-01", "2028-03-01")!.sum)).toBeNull();
});

it("유효한 다음 결제만 예상하고 무료·유료 이용과 실제 활동을 구분한다", () => {
  const report = collectReport(at);
  report.account("paid", member);
  report.account("trial", { ...member, sub: { ...member.sub!, plan: "trial", trialAt: due - 30 * DAY } });
  report.account("free", { created: start, site: { status: "draft", savedAt: new Date(at).toISOString() } });
  report.account("stopped", { ...member, login: start, sub: { ...member.sub!, renew: false } });
  report.account("old", { ...member, consent: { ...member.consent!, revoked: true } });
  report.account("waiting", { ...member, consent: { ...member.consent!, pending: "checking" } });
  report.account("sandbox", { ...member, consent: { ...member.consent!, mode: "test" } });
  report.account("banned", { ...member, sub: { ...member.sub!, suspended: true } });
  const { current, charges, activity } = report.finish();
  expect(current).toMatchObject({ paid: 5, trial: 1, paidActive: 4, freeActive: 2, inactivePaid: 1,
    forecast: 2 * PRICE, mrr: PRICE, pending: 1, disabled: 1 });
  expect(charges).toEqual([{ day: "2028-03-07", trial: 1, paid: 1 }]);
  expect(activity.hours).toEqual([6, 0, 0, 0, 0, 0]);
});

it("운영자의 시간대와 무관하게 입력한 한국 날짜·시각을 저장하고 잘못된 날짜를 거부한다", () => {
  const utc = Date.parse("2028-02-28T15:05:00Z");
  expect(periodInput(utc)).toBe("2028-02-29T00:05");
  expect(periodTime("2028-02-29T00:05")).toBe(utc);
  for (const value of ["", "2027-02-29T10:00", "2028-01-10T24:00", "2028-01-10T01:60"])
    expect(periodTime(value)).toBeNaN();
});

it("기한은 분 단위로 지정하고 지난 시각, 변동 없는 입력, 결제일 앞당기기를 거부한다", () => {
  const now = periodTime("2028-01-02T00:00");
  const end = now + 3 * 86400000;
  for (const value of [now, now - 60000, NaN, Infinity, end + 1, end])
    expect(periodIssue({ end: end + 35000 }, value, now)).toBeTruthy();
  expect(periodIssue({ end }, end - 60000, now)).toBe("");
  expect(periodIssue({ end, paidUntil: end }, end - 60000, now)).toContain("결제한 기간");
  expect(periodIssue({ end, renew: true }, end - 60000, now)).toContain("자동결제");
});
it("한국 시간 월말과 윤년, 다음 달 복귀 기준일", () => {
  const jan = Date.parse("2028-01-31T01:00:00+09:00");
  const feb = monthAfter(jan);
  expect(feb).toBe(Date.parse("2028-02-29T01:00:00+09:00"));
  expect(monthAfter(feb, 31)).toBe(Date.parse("2028-03-31T01:00:00+09:00"));
  expect(monthAfter(Date.parse("2026-12-27T04:00Z"))).toBe(Date.parse("2027-01-27T04:00Z"));
});
it("해지 예약은 남은 유료 기간을 없애지 않는다", () => {
  const s = { version: 1, plan: "paid", start: 5, end: 15, renew: false, cancelledAt: 9 } as const;
  expect(access(s, undefined, 14)).toBe("paid");
  expect(access(s, undefined, 15)).toBe("cancelled");
  expect(access({ ...s, suspended: true }, undefined, 14)).toBe("suspended");
});
it("환불은 결제 후 7일까지 전액, 이후 잔여 시간 기준 원 단위 올림", () => {
  const d = 86400000;
  expect(refundAmount(0, 30 * d, 7 * d)).toBe(PRICE);
  expect(PRICE).toBe(9900);
  expect(refundAmount(0, 30 * d, 10 * d)).toBe(6600);
  expect(refundAmount(0, 30 * d, 7 * d, 19800)).toBe(19800);
  expect(refundAmount(0, 30 * d, 10 * d, 19800)).toBe(13200);
  expect(refundAmount(0, 30 * d, 30 * d - 1)).toBe(1);
  expect(refundAmount(0, 30 * d, 30 * d)).toBe(0);
});
