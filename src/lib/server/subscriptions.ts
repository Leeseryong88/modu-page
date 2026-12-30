import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { periodBlocked, periodIssue } from "@/lib/access-period";
import {
  access,
  inPeriod,
  monthAfter,
  POLICY,
  PRICE,
  PREVIOUS_PRICE,
  refundAmount,
  type Refund,
  type Subscription,
  type Summary,
} from "@/lib/subscription";
import type { SiteRecord } from "@/lib/schema";
import { admin, AppError } from "./firebase";
import { testConfig } from "./toss-test-api";

export const isOperator = (uid: string) =>
  !!uid &&
  (process.env.MODU_ADMIN_UIDS ?? "")
    .split(",")
    .map((v) => v.trim())
    .includes(uid);
export const agreement = (uid: string) => admin().db.doc("agreements/" + uid);
const ref = (uid: string) => admin().db.doc("subscriptions/" + uid);
const refundRef = (uid: string) => admin().db.doc("refundRequests/" + uid);
const empty: Subscription = { version: 0 };

export async function agree(uid: string) {
  const { db } = admin();
  await db.runTransaction(async (tx) => {
    const doc = agreement(uid);
    if ((await tx.get(doc)).data()?.version === POLICY) return;
    const data = { version: POLICY, at: Date.now(), terms: true, privacy: true, age14: true };
    tx.set(doc, data);
    tx.create(doc.collection("versions").doc(POLICY), data);
  });
}
export function record(
  tx: Transaction,
  uid: string,
  s: Subscription,
  actor: string,
  action: string,
  note = "",
  detail: object = {},
) {
  const doc = ref(uid);
  tx.set(doc, { ...s, version: s.version + 1 });
  tx.create(doc.collection("events").doc(), {
    actor,
    action,
    note,
    at: Date.now(),
    version: s.version + 1,
    ...detail,
  });
}
// Called only after validation and all other reads, in the publish transaction.
function allowsSandboxTrial() {
  return process.env.MODU_TOSS_MODE !== "live" && process.env.VERCEL_ENV !== "production" &&
    (process.env.MODU_TOSS_MODE === "test" || process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true");
}

export async function publishAccess(
  tx: Transaction,
  uid: string,
  site: SiteRecord,
  trial?: string,
  checkoutVersion?: number,
) {
  const s = ((await tx.get(ref(uid))).data() as Subscription) ?? empty;
  const now = Date.now(),
    state = access(s, site, now);
  if (checkoutVersion !== undefined && !["free", "cancelled", "expired"].includes(state))
    throw new AppError(409, "구독 상태가 바뀌었어요. 구독 관리에서 확인해 주세요.");
  if (state === "legacy") return;
  if (state === "suspended") throw new AppError(403, "공개가 제한된 계정이에요. 고객센터에 문의해 주세요.");
  if (state === "paid" || state === "trial" || state === "support") return s.end!;
  // Only a local emulator or an explicit sandbox can create a trial during publication.
  if (!allowsSandboxTrial() || trial !== POLICY || s.trialAt || s.plan === "paid")
    throw new AppError(
      402,
      "공개하려면 구독이 필요해요. 구독 관리에서 확인해 주세요. 초안은 계속 만들 수 있어요.",
    );
  const end = monthAfter(now);
  if (checkoutVersion !== undefined) {
    testConfig();
    const checkout = admin().db.collection("memberTestCheckouts").doc(uid);
    const card = await tx.get(checkout);
    if (
      !card.get("billingKey") ||
      !card.get("customerKey") ||
      card.get("version") !== checkoutVersion ||
      !["ready", "refunded", "failed"].includes(card.get("stage"))
    )
      throw new AppError(409, "카드 등록 상태를 다시 확인해 주세요.");
    // This schedules one sandbox approval only. Never write a paid receipt
    // or production billing consent from test data.
    tx.update(checkout, {
      stage: "scheduled",
      orderId: null,
      error: null,
      due: end,
      policy: POLICY,
      consentAt: now,
      version: checkoutVersion + 1,
      updated: now,
    });
  }
  record(
    tx,
    uid,
    { plan: "trial", trialAt: now, start: now, end, renew: false, version: s.version },
    uid,
    "무료 구독 시작",
    "",
    {
      policy: POLICY,
      start: now,
      end,
      price: PRICE,
      charge: 0,
      recurringConsent: false,
      testCheckout: checkoutVersion !== undefined,
    },
  );
  return end;
}

function summarize(
  uid: string,
  s: Subscription,
  site?: SiteRecord,
  refund?: Refund,
  agreedAt?: number,
): Summary & { uid: string; refund?: Refund } {
  const state = access(s, site);
  const paidUntil = state === "paid" ? (s.paidUntil ?? s.end) : undefined;
  const paidAmount = s.paymentId ? (s.paidAmount ?? PREVIOUS_PRICE) : undefined;
  return {
    uid,
    state,
    version: s.version,
    end: s.end,
    paidUntil,
    paidAmount,
    start: s.start,
    plan: s.plan,
    trialAt: s.trialAt,
    renew: !!s.renew,
    agreedAt,
    admin: isOperator(uid),
    canStart:
      !s.suspended &&
      !s.trialAt &&
      s.plan !== "paid" &&
      (state === "free" || state === "expired" || state === "cancelled"),
    live: site?.status === "published" && inPeriod(site) && !s.suspended,
    slug: site?.slug ?? undefined,
    publicName: site?.status==="published"&&inPeriod(site)&&!s.suspended?site.published?.name:undefined,
    publishedAt: site?.publishedAt??undefined,
    publicationCheck:site?.publicationCheck,
    refund,
    estimate:
      paidUntil && s.paymentId && s.start && paidUntil > Date.now() && refund?.paymentId !== s.paymentId
        ? refundAmount(s.start, paidUntil, Date.now(), paidAmount)
        : undefined,
  };
}
export async function summaries(ids: string[]) {
  if (!ids.length) return [];
  const { db } = admin();
  const [subs, sites, refunds, agreements] = await Promise.all([
    db.getAll(...ids.map(ref)),
    db.getAll(...ids.map((id) => db.doc("sites/" + id)), { fieldMask: ["status", "slug", "accessUntil","published.name","publishedAt","publicationCheck"] }),
    db.getAll(...ids.map(refundRef)),
    db.getAll(...ids.map(agreement)),
  ]);
  return ids.map((id, i) =>
    summarize(
      id,
      (subs[i].data() as Subscription) ?? empty,
      sites[i].data() as SiteRecord | undefined,
      refunds[i].data() as Refund | undefined,
      agreements[i].data()?.at,
    ),
  );
}
export async function summary(uid: string) {
  return (await summaries([uid]))[0];
}
// The account view only needs the member-facing fields, including after a mutation.
export async function memberSummary(uid: string): Promise<Summary> {
  const { uid: owner, refund, ...data } = await summary(uid);
  if (allowsSandboxTrial()) {
    data.sandboxTrial = true;
    if (process.env.MODU_TOSS_MODE === "test") data.checkout = true;
  }
  if (process.env.MODU_TOSS_MODE === "live") data.liveBilling = true;
  if (owner !== uid) throw new AppError(403, "회원 정보를 확인해 주세요.");
  if (!refund) return data;
  const { status, amount, requested, answer } = refund;
  return { ...data, refund: { status, amount, requested, answer } };
}
export type Change = {
  action: "cancel" | "refund" | "suspend" | "restore" | "grant" | "approve" | "reject" | "settle" | "setEnd";
  version: number;
  note: string;
  days?: number;
  end?: number;
  confirmShorten?: boolean;
  amount?: number;
  requestId?: string;
};
export async function change(uid: string, actor: string, input: Change) {
  const { action, note, version } = input;
  const operator = isOperator(actor);
  if (!operator && (uid !== actor || !["cancel", "refund"].includes(action)))
    throw new AppError(403, "권한이 없어요.");
  if (!["cancel", "refund"].includes(action) || actor !== uid) {
    if (!operator || !note.trim() || isOperator(uid))
      throw new AppError(403, "처리 대상과 사유를 확인해 주세요.");
    await admin().auth.getUser(uid);
  }
  const { db } = admin();
  const owner = db.doc("sites/" + uid);
  return db.runTransaction(async (tx) => {
    const [sub, snap, request] = await tx.getAll(ref(uid), owner, refundRef(uid));
    const s = (sub.data() as Subscription) ?? empty;
    const site = snap.data() as SiteRecord | undefined;
    const refund = request.data() as Refund | undefined;
    const now = Date.now();
    if (s.version !== version) throw new AppError(409, "상태가 바뀌었어요. 새로고침 후 다시 확인해 주세요.");
    const state = access({ ...s, suspended: false }, site, now);
    const conflict = () => new AppError(409, "현재 상태에서는 처리할 수 없어요. 최신 상태를 확인해 주세요.");
    const consent = await tx.get(db.doc("billingConsents/" + uid));
    if (consent.get("pending")) throw new AppError(409, "결제 결과를 확인 중이에요. 확인 후 다시 시도해 주세요.");
    if (s.renew && action === "setEnd" && consent.get("mode") === "live")
      throw new AppError(409, "정기결제를 먼저 해지해 주세요.");
    if (action === "cancel" || action === "suspend" || action === "grant") {
      const checkout = db.collection("memberTestCheckouts").doc(uid);
      const test = await tx.get(checkout);
      if (test.get("stage") === "scheduled") {
        tx.update(checkout, { stage: "ready", due: null, version: test.get("version") + 1, updated: now });
      }
    }
    if (consent.get("mode") === "live" && ["cancel", "suspend", "grant", "refund", "approve"].includes(action))
      tx.update(consent.ref, { revoked: true, revokedAt: now, due: null, checkAt: null });
    const hide = () => {
      if (site?.status === "published" && site.slug) {
        tx.delete(db.doc("publicSites/" + site.slug));
        tx.update(owner, { status: "private" });
      }
    };
    switch (action) {
      case "setEnd": {
        const blocked = periodBlocked(s.suspended ? "suspended" : state, refund?.status);
        if (blocked) throw new AppError(409, blocked);
        const end = input.end;
        if (!end) throw new AppError(400, "종료 날짜와 시각을 입력해 주세요.");
        const paidUntil = state === "paid" ? (s.paidUntil ?? s.end) : undefined;
        const problem = periodIssue({ end: s.end, renew: s.renew, paidUntil }, end, now);
        if (problem) throw new AppError(400, problem);
        if (s.end && end < s.end && !input.confirmShorten)
          throw new AppError(400, "이용 기간 단축을 확인해 주세요.");
        // A real first charge requires separate consent to its exact date.
        if (s.renew && state !== "paid")
          throw new AppError(409, "기존 자동결제 예약을 먼저 확인해 주세요.");
        const active = state === "trial" || state === "support" || state === "paid";
        const checkout = db.doc("memberTestCheckouts/" + uid);
        const test = await tx.get(checkout);
        if (["charging", "refunding", "unknown"].includes(test.get("stage")))
          throw new AppError(409, "결제 처리 결과를 확인한 뒤 다시 시도해 주세요.");
        if (site?.status === "published" && site.slug) {
          const publicRef = db.doc("publicSites/" + site.slug);
          const live = await tx.get(publicRef);
          if (live.exists && live.get("ownerId") !== uid) throw conflict();
          if (active && inPeriod(site, now)) {
            if (!live.exists || live.get("accessUntil") !== site.accessUntil) throw conflict();
            tx.update(publicRef, { accessUntil: end });
            tx.update(owner, { accessUntil: end });
          } else {
            // A lapsed snapshot must not become public again without its owner.
            hide();
          }
        }
        if (test.get("stage") === "scheduled") {
          const keep = state === "trial" && test.get("due") === s.end;
          tx.update(checkout, {
            stage: keep ? "scheduled" : "ready",
            due: keep ? end : null,
            version: test.get("version") + 1,
            updated: now,
          });
        }
        const updated: Subscription = active
          ? { ...s, end, ...(paidUntil && { paidUntil }) }
          : { plan: "support", start: now, end, renew: false, version, ...(s.trialAt && { trialAt: s.trialAt }) };
        record(tx, uid, updated, actor, "이용 기간 수정", note, {
          period: { before: s.end ?? null, after: end },
        });
        return;
      }
      case "cancel": {
        if ((state === "paid" || state === "expired") && s.renew) {
          record(tx, uid, { ...s, renew: false, cancelledAt: now }, actor, "다음 결제 해지", note);
          return;
        }
        if (state !== "trial" && state !== "support") throw conflict();
        hide();
        record(tx, uid, { ...s, end: now, renew: false, cancelledAt: now }, actor, "무료 이용 종료", note);
        return;
      }
      case "grant": {
        if (
          !input.days ||
          refund?.status === "pending" ||
          s.suspended ||
          state === "paid" ||
          state === "trial" ||
          state === "legacy"
        )
          throw conflict();
        const end = Math.max(now, s.end ?? 0) + input.days * 86400000;
        if (state === "support" && site?.status === "published" && site.slug) {
          tx.update(owner, { accessUntil: end });
          tx.update(db.doc("publicSites/" + site.slug), { accessUntil: end });
        } else hide();
        record(
          tx,
          uid,
          {
            plan: "support",
            start: state === "support" ? s.start : now,
            end,
            version,
            renew: false,
            ...(s.trialAt ? { trialAt: s.trialAt } : {}),
          },
          actor,
          "지원 이용권 " + input.days + "일",
          note,
          { end },
        );
        return;
      }
      case "suspend":
      case "restore": {
        if (!!s.suspended === (action === "suspend")) throw conflict();
        if (action === "suspend") hide();
        record(
          tx,
          uid,
          { ...s, suspended: action === "suspend", renew: false },
          actor,
          action === "suspend" ? "공개 제한" : "제한 해제",
          note,
        );
        return;
      }
      case "refund": {
        if (
          actor !== uid ||
          state !== "paid" ||
          !s.paymentId ||
          !s.start ||
          !s.end ||
          (s.paidUntil ?? s.end) <= now ||
          !note.trim() ||
          refund?.paymentId === s.paymentId ||
          refund?.status === "pending" ||
          refund?.status === "approved"
        )
          throw conflict();
        const paidAmount = s.paidAmount ?? PREVIOUS_PRICE;
        const value: Refund = {
          id: crypto.randomUUID(),
          uid,
          paymentId: s.paymentId,
          status: "pending",
          paidAmount,
          amount: refundAmount(s.start, s.paidUntil ?? s.end, now, paidAmount),
          reason: note,
          requested: now,
        };
        tx.set(refundRef(uid), value);
        record(tx, uid, { ...s, renew: false, cancelledAt: now }, actor, "환불 신청", note, {
          refund: value,
        });
        return;
      }
      default: {
        if (
          !refund ||
          input.requestId !== refund.id ||
          refund.status !== (action === "settle" ? "approved" : "pending")
        )
          throw conflict();
        const status = action === "reject" ? "rejected" : action === "approve" ? "approved" : "settled";
        if (action === "approve") {
          const limit = refund.paidAmount ?? PREVIOUS_PRICE;
          if (!input.amount || !Number.isSafeInteger(input.amount) || input.amount < refund.amount || input.amount > limit)
            throw conflict();
          if (s.paymentId === refund.paymentId) {
            hide();
            s.end = now;
            s.renew = false;
            s.cancelledAt = now;
          }
        }
        const value = {
          ...refund,
          status,
          answer: note,
          amount: action === "approve" ? input.amount : refund.amount,
        };
        tx.set(refundRef(uid), value);
        record(
          tx,
          uid,
          s,
          actor,
          "환불 " + { approved: "승인", rejected: "반려", settled: "지급 확인" }[status],
          note,
          { refund: value },
        );
      }
    }
  });
}
