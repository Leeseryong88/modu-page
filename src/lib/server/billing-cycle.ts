import "server-only";
import { admin, AppError } from "./firebase";
import { FREE_PERIOD, POLICY, PREVIOUS_PRICE, PRICE, monthAfter, type Subscription } from "@/lib/subscription";
import { record } from "./subscriptions";

// Only server-confirmed payment receipts can extend access.
export type BillingConsent = {
  uid: string;
  acceptedAt: number;
  firstChargeAt: number;
  methodRef: string;
  monthlyKRW: number;
  pendingAmount?: number | null;
  policy: string;
  revoked: boolean;
  restart?: boolean;
  registrationTrial?: boolean;
};
// Only existing consents at the former rate can renew at the lower rate.
// New enrollments must always quote PRICE exactly.
function eligibleRate(consent: BillingConsent) {
  return consent.monthlyKRW === PRICE || consent.monthlyKRW === PREVIOUS_PRICE;
}

// An order already sent before the price change can only be looked up.
// All new claims persist the amount independently of the original agreement.
export function pendingAmount(consent: BillingConsent) {
  return consent.pendingAmount ?? consent.monthlyKRW;
}

export function duePeriod(uid: string, s: Subscription, consent: BillingConsent, now: number) {
  const first = s.plan === "trial";
  if (
    !s.end ||
    !s.trialAt ||
    s.suspended ||
    s.cancelledAt ||
    !s.renew ||
    (!first && s.plan !== "paid") ||
    consent.uid !== uid ||
    consent.revoked ||
    consent.policy !== POLICY ||
    !consent.methodRef ||
    !eligibleRate(consent) ||
    (!consent.restart && consent.firstChargeAt !==
      (consent.registrationTrial ? s.trialAt + FREE_PERIOD : monthAfter(s.trialAt))) ||
    !Number.isSafeInteger(consent.acceptedAt) ||
    consent.acceptedAt < s.trialAt ||
    consent.acceptedAt < consent.firstChargeAt - FREE_PERIOD ||
    (consent.restart ? consent.acceptedAt !== consent.firstChargeAt : consent.acceptedAt >= consent.firstChargeAt) ||
    now < s.end ||
    (first && s.end !== consent.firstChargeAt)
  )
    return null;
  const anchor = new Date((consent.restart || consent.registrationTrial ? consent.firstChargeAt : s.trialAt) + 9 * 3600000).getUTCDate();
  const end = monthAfter(s.end, anchor);
  if (now >= end) return null;
  return { start: s.end, end, amount: PRICE, version: s.version };
}

// Only a backend worker that verified the provider response may call this.
// On a stale subscription the caller must reconcile/void the charge, never reopen.
export async function applyVerifiedPeriod(
  uid: string,
  receipt: { orderId: string; amount: number; version: number; start: number },
  paymentKey?: string,
) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(receipt.orderId) || (receipt.amount !== PRICE && receipt.amount !== PREVIOUS_PRICE))
    throw new AppError(400, "결제 정보를 확인해 주세요.");
  const { db } = admin();
  await db.runTransaction(async (tx) => {
    const order = db.doc("billingOrders/" + receipt.orderId);
    const owner = db.doc("sites/" + uid);
    const [prior, sub, permission, site] = await tx.getAll(
      order,
      db.doc("subscriptions/" + uid),
      db.doc("billingConsents/" + uid),
      owner,
    );
    const conflict = () => new AppError(409, "구독과 승인 상태를 대조해 주세요.");
    if (prior.exists) {
      if (prior.get("uid") !== uid || prior.get("start") !== receipt.start || prior.get("amount") !== receipt.amount) throw conflict();
      return;
    }
    if (!sub.exists || !permission.exists) throw conflict();
    const s = sub.data() as Subscription;
    const consent = permission.data() as BillingConsent;
    const restart = consent.restart && receipt.start === consent.firstChargeAt && s.end && s.end <= receipt.start;
    const due = restart && !s.suspended && !s.renew && !consent.revoked &&
      consent.uid === uid && consent.policy === POLICY && eligibleRate(consent) &&
      consent.acceptedAt === receipt.start && receipt.start <= Date.now() && Date.now() < monthAfter(receipt.start)
      ? { start: receipt.start, end: monthAfter(receipt.start), version: s.version }
      : duePeriod(uid, s, consent, Date.now());
    if (!due || receipt.version !== due.version || receipt.start !== due.start) throw conflict();
    const operational = permission.get("mode") === "live";
    const expected = operational ? pendingAmount(consent) : PRICE;
    if (receipt.amount !== expected || receipt.amount > consent.monthlyKRW) throw conflict();
    if (operational || paymentKey || consent.restart) {
      if (!paymentKey || permission.get("mode") !== "live" || permission.get("pending") !== receipt.orderId ||
        permission.get("due") !== due.start || permission.get("subVersion") !== s.version) throw conflict();
    }
    const live = site.data();
    if (!restart && live?.status === "published" && live.slug && live.accessUntil === due.start) {
      const snapshot = db.doc("publicSites/" + live.slug);
      const before = (await tx.get(snapshot)).data();
      if (before?.ownerId !== uid || before.accessUntil !== due.start) throw conflict();
      tx.update(snapshot, { accessUntil: due.end });
      tx.update(owner, { accessUntil: due.end });
    }
    if (operational)
      tx.update(permission.ref, { pending: null, pendingAmount: null, due: due.end, checkAt: due.end, lastOrder: receipt.orderId, error: null });
    tx.create(order, { uid, ...receipt, end: due.end, recordedAt: Date.now(), ...(paymentKey && { paymentKey }) });
    const renewed = { ...s, plan: "paid" as const, start: due.start, end: due.end, paidUntil: due.end,
      paymentId: receipt.orderId, paidAmount: receipt.amount, renew: true };
    delete renewed.cancelledAt;
    record(
      tx,
      uid,
      renewed,
      "billing",
      "월 구독 승인",
      "",
      { receipt },
    );
  });
}
