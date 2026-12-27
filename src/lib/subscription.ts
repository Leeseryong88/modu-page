export const POLICY = "2026-12-27.1";
export const PRICE = 19800;
export type Plan = "trial" | "paid" | "support";
export type Subscription = {
  plan?: Plan;
  start?: number;
  end?: number;
  trialAt?: number;
  renew?: boolean;
  suspended?: boolean;
  cancelledAt?: number;
  paymentId?: string;
  version: number;
};
export type Entitlement = { accessUntil?: number };
export type Access = Plan | "free" | "expired" | "cancelled" | "legacy" | "suspended";
export const labels: Record<Access, string> = {
  free: "무료 제작",
  trial: "첫 달 무료",
  paid: "월 구독",
  support: "지원 이용권",
  legacy: "기존 공개 유지",
  expired: "이용 기간 종료",
  cancelled: "구독 해지",
  suspended: "공개 제한",
};
export const dateK = (ms: number) =>
  new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "long", timeStyle: "short" }).format(
    ms,
  );
export function monthAfter(start: number, anchor?: number) {
  const offset = 9 * 3600_000;
  const d = new Date(start + offset);
  const day = anchor ?? d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 2, 0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.getTime() - offset;
}
export function inPeriod(site: Entitlement, now = Date.now()) {
  return site.accessUntil === undefined || (typeof site.accessUntil === "number" && site.accessUntil > now);
}
export function access(s: Subscription, site?: Entitlement & { status: string }, now = Date.now()): Access {
  if (s.suspended) return "suspended";
  if (s.plan && s.start !== undefined && s.start <= now && s.end && s.end > now) return s.plan;
  if (!s.plan && !s.trialAt && site?.status === "published" && site.accessUntil === undefined)
    return "legacy";
  if (s.cancelledAt) return "cancelled";
  return s.plan ? "expired" : "free";
}
export function refundAmount(start: number, end: number, request: number) {
  if (end <= start || request >= end) return 0;
  if (request <= start + 7 * 86400000) return PRICE;
  return Math.ceil((PRICE * (end - request)) / (end - start));
}
export type Refund = {
  id: string;
  uid: string;
  paymentId: string;
  requested: number;
  amount: number;
  status: "pending" | "approved" | "rejected" | "settled";
  reason: string;
  answer?: string;
};
export type Summary = {
  uid: string;
  state: Access;
  version: number;
  end?: number;
  renew: boolean;
  canStart: boolean;
  refund?: Refund;
  estimate?: number;
  agreedAt?: number;
  admin: boolean;
  slug?: string;
  live: boolean;
  plan?: Plan;
  start?: number;
  trialAt?: number;
};
export type Member = Summary & {
  email: string;
  disabled: boolean;
  created: string;
  lastLogin: string;
  history?: { at: number; action: string; actor: string; note: string }[];
};
export type Directory = {
  items: Member[];
  next?: string;
  queue: Refund[];
  counts: { members: number; trials: number; restricted: number };
};
