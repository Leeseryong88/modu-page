import { it, expect } from "vitest";
import { access, monthAfter, refundAmount, PRICE } from "@/lib/subscription";
import { periodInput, periodIssue, periodTime } from "@/lib/access-period";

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
