import "server-only";
import { randomUUID } from "node:crypto";
import { access, firstChargeDay, FREE_PERIOD, monthAfter, POLICY, PRICE, type Subscription } from "@/lib/subscription";
import { admin, AppError } from "./firebase";
import { record } from "./subscriptions";
import { applyVerifiedPeriod, duePeriod, pendingAmount, type BillingConsent } from "./billing-cycle";
import { authorizedPayment, BillingError, deleteCard, issueCard, liveConfig } from "./toss-live-api";

const day = 86400000;
const cardRef = (uid: string) => admin().db.doc("liveBillingMethods/" + uid);
const consentRef = (uid: string) => admin().db.doc("billingConsents/" + uid);
const subRef = (uid: string) => admin().db.doc("subscriptions/" + uid);
const conflict = () => new AppError(409, "결제 상태가 바뀌었어요. 구독 관리에서 다시 확인해 주세요.");
type Card = { customerKey: string; billingKey: string };
type Job = { uid: string; orderId: string; start: number; version: number; amount: number; card?: Card };

export async function billingView(uid: string) {
  liveConfig();
  const [card, consent, sub] = await admin().db.getAll(cardRef(uid), consentRef(uid), subRef(uid));
  const live = consent.get("mode") === "live";
  return {
    version: card.get("version") ?? 0,
    registered: !!card.get("billingKey"),
    pending: live && !!consent.get("pending"),
    orderId: (live && consent.get("pending")) || sub.get("paymentId") || null,
    failed: live && !!consent.get("error"),
    now: Date.now(),
  };
}

type Enrollment = {
  version: number;
  subVersion: number;
  // New trial: quoted KST date. Existing trial: exact expiry. Resubscription: immediate.
  firstChargeAt: string | number | null;
  recurring: true;
  monthlyKRW: number;
  accept: string;
};

async function validateEnrollment(tx: FirebaseFirestore.Transaction, uid: string, input: Enrollment) {
  const { db } = admin();
  const [sub, consent, refund, agreement, site] = await tx.getAll(subRef(uid), consentRef(uid),
    db.doc("refundRequests/" + uid), db.doc("agreements/" + uid), db.doc("sites/" + uid));
  const s = (sub.data() as Subscription | undefined) ?? { version: 0 };
  const now = Date.now();
  const state = access(s, site.exists ? { status: site.get("status"), accessUntil: site.get("accessUntil") } : undefined, now);
  if (!input || input.recurring !== true || input.accept !== POLICY || input.monthlyKRW !== PRICE ||
      s.suspended || s.renew || s.version !== input.subVersion || consent.get("pending") ||
      agreement.get("version") !== POLICY || ["pending", "approved"].includes(refund.get("status"))) throw conflict();

  const registrationTrial = typeof input.firstChargeAt === "string";
  const restart = input.firstChargeAt === null;
  if (registrationTrial) {
    if (s.trialAt || s.plan === "paid" || !["free", "expired", "cancelled"].includes(state) ||
        input.firstChargeAt !== firstChargeDay(now)) throw conflict();
  } else if (restart) {
    if (!s.trialAt || !s.end || s.end > now || !["expired", "cancelled"].includes(state)) throw conflict();
  } else if (state !== "trial" || !s.trialAt || !s.end || s.end !== input.firstChargeAt ||
      s.end !== monthAfter(s.trialAt) || s.end - now > FREE_PERIOD || s.cancelledAt) throw conflict();
  const due = registrationTrial ? now + FREE_PERIOD : restart ? now : s.end!;
  return { s, now, due, registrationTrial, restart };
}

export async function beginRegistration(uid: string, input: Enrollment) {
  const { clientKey, mid } = liveConfig();
  const customerKey = randomUUID();
  await admin().db.runTransaction(async tx => {
    const card = await tx.get(cardRef(uid));
    const { now } = await validateEnrollment(tx, uid, input);
    if (card.get("billingKey") || (card.get("version") ?? 0) !== input.version ||
        card.get("issuingUntil") > now) throw conflict();
    tx.set(card.ref, { mid, version: input.version + 1, customerKey, expires: now + 900000,
      enrollment: input, requestedAt: now });
  });
  return { clientKey, customerKey };
}

// The card, consent and subscription become effective together after successful authentication.
async function activate(tx: FirebaseFirestore.Transaction, uid: string, card: Card,
  input: Enrollment, requestedAt?: number): Promise<Job | null> {
  const { s, now, due, registrationTrial, restart } = await validateEnrollment(tx, uid, input);
  const orderId = restart ? "mp_live_" + randomUUID() : null;
  const terms: BillingConsent = {
    uid, acceptedAt: now, firstChargeAt: due, methodRef: card.customerKey,
    monthlyKRW: PRICE, policy: POLICY, revoked: false, restart, registrationTrial,
  };
  tx.set(consentRef(uid), { ...terms, mode: "live", due, pending: orderId, pendingAmount: orderId ? PRICE : null, subVersion: s.version + 1,
    claimedAt: restart ? now : null, checkAt: restart ? now + 120000 : due });
  const next: Subscription = registrationTrial
    ? { plan: "trial", trialAt: now, start: now, end: due, renew: true, version: s.version }
    : { ...s, renew: !restart };
  record(tx, uid, next, uid, registrationTrial ? "정기구독 시작 · 첫 30일 무료" : "월 자동결제 동의", "", {
    method: "CARD", requestedAt: requestedAt ?? now, acceptedAt: now, firstChargeAt: due,
    policy: POLICY, price: PRICE, restart, registrationTrial,
  });
  return orderId ? { uid, orderId, version: s.version + 1, start: now, amount: PRICE, card } : null;
}

export async function finishRegistration(uid: string, customerKey: string, authKey: string) {
  const { mid } = liveConfig();
  const { db } = admin();
  const ref = cardRef(uid);
  const version = await db.runTransaction(async tx => {
    const card = await tx.get(ref);
    if (card.get("mid") !== mid || card.get("customerKey") !== customerKey || !card.get("expires") ||
        card.get("expires") < Date.now() || card.get("billingKey") || !card.get("enrollment")) throw conflict();
    await validateEnrollment(tx, uid, card.get("enrollment"));
    tx.update(ref, { expires: 0, issuingUntil: Date.now() + 120000 });
    return card.get("version") as number;
  });
  let billingKey: string;
  try {
    billingKey = await issueCard(customerKey, authKey);
  } catch {
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).get("version") === version) tx.update(ref, { issuingUntil: 0 });
    });
    throw new AppError(502, "결제카드를 등록하지 못했어요. 구독이나 결제가 시작되지 않았어요.");
  }
  const job = await db.runTransaction(async tx => {
    const card = await tx.get(ref);
    if (card.get("version") !== version || card.get("customerKey") !== customerKey ||
        card.get("billingKey") || card.get("issuingUntil") < Date.now()) throw conflict();
    const result = await activate(tx, uid, { billingKey, customerKey }, card.get("enrollment"), card.get("requestedAt"));
    tx.set(ref, { mid, billingKey, customerKey, version: version + 1 });
    return result;
  }).catch(async e => {
    // Only revoke an unused provider key on a known rejection, never on an ambiguous commit.
    if (e instanceof AppError && e.status === 409) await deleteCard(billingKey);
    throw e;
  });
  if (job) await settle(job);
}

export async function unregister(uid: string, version: number) {
  const ref = cardRef(uid);
  const key = await admin().db.runTransaction(async tx => {
    const [card, sub, consent] = await tx.getAll(ref, subRef(uid), consentRef(uid));
    if (!card.get("billingKey") || card.get("version") !== version || sub.get("renew") ||
        consent.get("pending") || card.get("mid") !== liveConfig().mid) throw conflict();
    tx.update(ref, { removing: true });
    return card.get("billingKey") as string;
  });
  await deleteCard(key);
  await admin().db.runTransaction(async tx => {
    if ((await tx.get(ref)).get("version") === version) tx.set(ref, { version: version + 1 });
  });
}

function cardData(card: FirebaseFirestore.DocumentSnapshot): Card {
  if (card.get("mid") !== liveConfig().mid || !card.get("customerKey") ||
      !card.get("billingKey") || card.get("removing")) throw conflict();
  return { customerKey: card.get("customerKey"), billingKey: card.get("billingKey") };
}

// Members with a card from before the migration must opt in explicitly.
export async function subscribe(uid: string, input: Enrollment) {
  const job = await admin().db.runTransaction(async tx => {
    const method = await tx.get(cardRef(uid));
    if (method.get("version") !== input.version) throw conflict();
    return activate(tx, uid, cardData(method), input);
  });
  if (job) await settle(job);
}

// A committed claim is never resubmitted. A timeout or a worker crash only triggers GETs.
async function settle(job: Job) {
  const { uid, orderId, version, start, amount } = job;
  let paymentKey;
  try {
    paymentKey = await authorizedPayment(orderId, job.card, amount);
  } catch (e) {
    const code = e instanceof BillingError ? e.code : "UNKNOWN";
    const rejected = e instanceof BillingError && !e.uncertain && (!!job.card || code === "PAYMENT_NOT_ACTIVE");
    const definitive = await admin().db.runTransaction(async tx => {
      const [consent, sub] = await tx.getAll(consentRef(uid), subRef(uid));
      if (consent.get("pending") !== orderId) return;
      const now = Date.now();
      // A crash before the provider received the POST can leave no order at all.
      const missing = !job.card && e instanceof BillingError && !e.uncertain && code === "NOT_FOUND_PAYMENT"
        ? (consent.get("missing") ?? 0) + 1 : 0;
      const absent = missing >= 3 && now - consent.get("claimedAt") >= 30 * 60000;
      if (!rejected && !absent) {
        tx.update(consent.ref, { error: code, missing, checkAt: now + 300000 });
        return false;
      }
      tx.update(consent.ref, { error: code, revoked: true, pending: null, pendingAmount: null, due: null, checkAt: null });
      record(tx, uid, { ...sub.data() as Subscription, renew: false }, "billing", "결제 미승인", "", { orderId, code });
      return true;
    });
    throw new AppError(502, definitive ? "결제가 승인되지 않았어요. 결제수단을 확인해 주세요." :
      "승인 결과를 확인 중이에요. 중복 결제하지 말고 구독 관리에서 확인해 주세요.");
  }
  await applyVerifiedPeriod(uid, { orderId, amount, version, start }, paymentKey);
}

async function claim(uid: string): Promise<Job | null> {
  const { db, auth } = admin();
  const user = await auth.getUser(uid).catch(e => {
    if (e.code === "auth/user-not-found") return null;
    throw e;
  });
  return db.runTransaction(async tx => {
    const [consent, card, sub, agreement] = await tx.getAll(consentRef(uid), cardRef(uid), subRef(uid), db.doc("agreements/" + uid));
    const now = Date.now();
    const c = consent.data();
    if (!c || c.mode !== "live" || !c.checkAt || c.checkAt > now || c.revoked) return null;
    if (c.pending) {
      tx.update(consent.ref, { checkAt: now + 300000 });
      return { uid, orderId: c.pending, start: c.due, version: c.subVersion, amount: pendingAmount(c as BillingConsent) };
    }
    const s = sub.data() as Subscription;
    const period = s && duePeriod(uid, s, c as BillingConsent, now);
    if (!user || user.disabled || !period || c.due !== period.start || now - c.due > day ||
        agreement.get("version") !== POLICY || c.methodRef !== card.get("customerKey")) {
      tx.update(consent.ref, { revoked: true, due: null, checkAt: null, error: "RENEWAL_STOPPED" });
      if (s?.renew) record(tx, uid, { ...s, renew: false }, "billing", "자동결제 중단");
      return null;
    }
    const orderId = "mp_live_" + randomUUID();
    tx.update(consent.ref, { pending: orderId, pendingAmount: period.amount, subVersion: period.version, claimedAt: now, missing: 0, checkAt: now + 120000 });
    return { uid, orderId, start: period.start, version: period.version, amount: period.amount, card: cardData(card) };
  });
}

export async function runBillingCron() {
  liveConfig();
  const { db } = admin();
  const at = Date.now();
  const rows = await db.collection("billingConsents").where("checkAt", ">", 0).where("checkAt", "<=", at).limit(20).get();
  const results = await Promise.allSettled(rows.docs.map(async doc => {
    const job = await claim(doc.id);
    if (job) await settle(job);
  }));
  const result = { at, due: rows.size, failed: results.filter(r => r.status === "rejected").length };
  await db.doc("billingSystem/cron").set(result);
  return result;
}
