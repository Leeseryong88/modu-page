import { it, expect } from "vitest";
import { access, monthAfter, refundAmount, PRICE } from "@/lib/subscription";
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
  expect(refundAmount(0, 30 * d, 10 * d)).toBe(13200);
  expect(refundAmount(0, 30 * d, 30 * d - 1)).toBe(1);
  expect(refundAmount(0, 30 * d, 30 * d)).toBe(0);
});
