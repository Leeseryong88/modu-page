import "server-only";
import { admin, AppError } from "./firebase";
import { POLICY, PRICE, monthAfter, type Subscription } from "@/lib/subscription";
import { record } from "./subscriptions";

// Server-side handoff for a future provider. No browser route accepts receipts
// or card information. Consent must be loaded from a separate trusted record.
export type BillingConsent = {
  uid: string;
  acceptedAt: number;
  firstChargeAt: number;
  methodRef: string;
  monthlyKRW: number;
  policy: string;
  revoked: boolean;
};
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
    consent.monthlyKRW !== PRICE ||
    consent.firstChargeAt !== monthAfter(s.trialAt) ||
    !Number.isSafeInteger(consent.acceptedAt) ||
    consent.acceptedAt < s.trialAt ||
    consent.acceptedAt < consent.firstChargeAt - 30 * 86400000 ||
    consent.acceptedAt >= consent.firstChargeAt ||
    now < s.end ||
    (first && s.end !== consent.firstChargeAt)
  )
    return null;
  const anchor = new Date(s.trialAt + 9 * 3600000).getUTCDate();
  const end = monthAfter(s.end, anchor);
  if (now >= end) return null;
  return { start: s.end, end, amount: PRICE, version: s.version };
}

// Only a backend worker that verified the provider response may call this.
// On a stale subscription the caller must reconcile/void the charge, never reopen.
export async function applyVerifiedPeriod(
  uid: string,
  receipt: { orderId: string; amount: number; version: number; start: number },
) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(receipt.orderId) || receipt.amount !== PRICE)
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
      if (prior.data()?.uid !== uid || prior.data()?.start !== receipt.start) throw conflict();
      return;
    }
    if (!sub.exists || !permission.exists) throw conflict();
    const s = sub.data() as Subscription;
    const due = duePeriod(uid, s, permission.data() as BillingConsent, Date.now());
    if (!due || receipt.version !== due.version || receipt.start !== due.start) throw conflict();
    const live = site.data();
    if (live?.status === "published" && live.slug && live.accessUntil === due.start) {
      const snapshot = db.doc("publicSites/" + live.slug);
      const before = (await tx.get(snapshot)).data();
      if (before?.ownerId !== uid || before.accessUntil !== due.start) throw conflict();
      tx.update(snapshot, { accessUntil: due.end });
      tx.update(owner, { accessUntil: due.end });
    }
    tx.create(order, { uid, ...receipt, end: due.end, recordedAt: Date.now() });
    record(
      tx,
      uid,
      { ...s, plan: "paid", start: due.start, end: due.end, paidUntil: due.end, paymentId: receipt.orderId },
      "billing",
      "월 구독 승인",
      "",
      { receipt },
    );
  });
}
