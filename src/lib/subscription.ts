export const POLICY = "2026-12-27.1";
export const PRICE = 9900;
// Before the reduction, all paid periods had this price and no paidAmount field.
export const PREVIOUS_PRICE = 19800;
export const formatKRW = (value: number) => value.toLocaleString("ko-KR") + "원";
export const MONTHLY_PRICE = formatKRW(PRICE);
export const FREE_PERIOD = 30 * 86400000;
export const firstChargeDay = (start: number) =>
  new Date(start + FREE_PERIOD + 9 * 3600000).toISOString().slice(0, 10);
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
  paidAmount?: number;
  /** End of the purchased cycle, excluding any additional time granted by support. */
  paidUntil?: number;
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
export function refundAmount(start: number, end: number, request: number, paidAmount = PRICE) {
  if (end <= start || request >= end) return 0;
  if (request <= start + 7 * 86400000) return paidAmount;
  return Math.ceil((paidAmount * (end - request)) / (end - start));
}
export type Refund = {
  id: string;
  uid: string;
  paymentId: string;
  paidAmount?: number;
  requested: number;
  amount: number;
  status: "pending" | "approved" | "rejected" | "settled";
  reason: string;
  answer?: string;
};
export type Summary = {
  publicName?: string;
  publishedAt?: string;
  publicationCheck?: {policy:string; at:string; revision:number};
  checkout?: boolean;
  sandboxTrial?: boolean;
  liveBilling?: boolean;
  state: Access;
  version: number;
  end?: number;
  renew: boolean;
  paidUntil?: number;
  paidAmount?: number;
  canStart: boolean;
  refund?: Pick<Refund, "status" | "requested" | "amount" | "answer">;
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
  uid: string;
  refund?: Refund;
  email: string;
  disabled: boolean;
  created: string;
  lastLogin: string;
  history?: {
    at: number; action: string; actor: string; note: string;
    period?: { before: number | null; after: number };
  }[];
};
export const memberFilters = {
  all: "전체 계정",
  sites: "홈페이지 발행 이력",
  members: "약관 동의 회원",
  trials: "누적 체험 회원",
  ending: "7일 내 이용 기한",
  restricted: "공개 제한",
  pending: "환불 검토",
  approved: "지급 대기",
  trial: "무료 체험 기간 중",
  paid: "유료 구독 기간 중",
  support: "지원 이용 기간 중",
  rejected: "환불 반려",
  settled: "지급 확인",
};
export type MemberFilter = keyof typeof memberFilters;
export type Overview = {
  pendingSupport: number;
  newQuotes: number;
  newReports: number;
  priorityReports: number;
  at: number;
  members: number;
  trials: number;
  restricted: number;
  ending: number;
  pending: number;
  approved: number;
  pendingAmount: number;
  approvedAmount: number;
};
export type Directory = {
  items: Member[];
  next?: string;
};
