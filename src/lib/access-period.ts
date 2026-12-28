import type { Access, Refund } from "./subscription";

const kst = 9 * 3_600_000;
const minute = 60_000;
const lastInput = Date.parse("9999-12-31T23:59:00+09:00");

// datetime-local has no timezone. An operator abroad must edit the same instant.
export function periodInput(ms: number) {
  return new Date(ms + kst).toISOString().slice(0, 16);
}

export function periodTime(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return NaN;
  const ms = Date.parse(value + ":00+09:00");
  return Number.isFinite(ms) && periodInput(ms) === value ? ms : NaN;
}

export function periodBlocked(state: Access, refund?: Refund["status"]) {
  if (state === "suspended") return "공개 제한을 해제한 뒤 이용 기간을 수정할 수 있어요.";
  if (state === "legacy") return "기존 공개 유지 회원은 종료 기한이 없어요.";
  if (refund === "pending" || refund === "approved") return "환불 처리를 마친 뒤 이용 기간을 수정할 수 있어요.";
  return "";
}

type Term = { end?: number; paidUntil?: number; renew?: boolean };
export function periodIssue(current: Term, end: number, now: number) {
  if (!Number.isSafeInteger(end) || end % minute || end > lastInput)
    return "종료 날짜와 시각을 확인해 주세요.";
  if (end <= now) return "현재 시각 이후로 지정해 주세요.";
  if (current.end && periodInput(end) === periodInput(current.end)) return "현재 이용 기한과 다른 시각을 선택해 주세요.";
  if (current.paidUntil && end < current.paidUntil) return "이미 결제한 기간은 줄일 수 없어요.";
  if (current.renew && current.end && end < current.end) return "예정된 자동결제 시각을 앞당길 수 없어요.";
  return "";
}
