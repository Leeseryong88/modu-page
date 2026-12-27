import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import {
  access,
  inPeriod,
  monthAfter,
  POLICY,
  PRICE,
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
  if (trial !== POLICY || s.trialAt || s.plan === "paid")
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
  const paid = s.plan === "paid" && !!s.paymentId && !!s.start && !!s.end;
  return {
    uid,
    state,
    version: s.version,
    end: s.end,
    start: s.start,
    plan: s.plan,
    trialAt: s.trialAt,
    renew: state === "paid" && !!s.renew,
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
      paid && s.end! > Date.now() && refund?.paymentId !== s.paymentId
        ? refundAmount(s.start!, s.end!, Date.now())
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
  if (process.env.MODU_TOSS_MODE === "test") data.checkout = true;
  if (owner !== uid) throw new AppError(403, "회원 정보를 확인해 주세요.");
  if (!refund) return data;
  const { status, amount, requested, answer } = refund;
  return { ...data, refund: { status, amount, requested, answer } };
}
export type Change = {
  action: "cancel" | "refund" | "suspend" | "restore" | "grant" | "approve" | "reject" | "settle";
  version: number;
  note: string;
  days?: number;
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
    if (action === "cancel" || action === "suspend" || action === "grant") {
      const checkout = db.collection("memberTestCheckouts").doc(uid);
      const test = await tx.get(checkout);
      if (test.get("stage") === "scheduled") {
        tx.update(checkout, { stage: "ready", due: null, version: test.get("version") + 1, updated: now });
      }
    }
    const hide = () => {
      if (site?.status === "published" && site.slug) {
        tx.delete(db.doc("publicSites/" + site.slug));
        tx.update(owner, { status: "private" });
      }
    };
    switch (action) {
      case "cancel": {
        if (state === "paid" && s.renew) {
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
          !note.trim() ||
          refund?.paymentId === s.paymentId ||
          refund?.status === "pending" ||
          refund?.status === "approved"
        )
          throw conflict();
        const value: Refund = {
          id: crypto.randomUUID(),
          uid,
          paymentId: s.paymentId,
          status: "pending",
          amount: refundAmount(s.start, s.end, now),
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
          if (!input.amount || input.amount < refund.amount || input.amount > PRICE) throw conflict();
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
