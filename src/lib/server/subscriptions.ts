import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import type { UserRecord } from "firebase-admin/auth";
import {
  access,
  inPeriod,
  monthAfter,
  POLICY,
  PRICE,
  refundAmount,
  type Directory,
  type Member,
  type Refund,
  type Subscription,
  type Summary,
} from "@/lib/subscription";
import type { SiteRecord } from "@/lib/schema";
import { admin, AppError } from "./firebase";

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
export async function publishAccess(tx: Transaction, uid: string, site: SiteRecord, trial?: string) {
  const s = ((await tx.get(ref(uid))).data() as Subscription) ?? empty;
  const now = Date.now(),
    state = access(s, site, now);
  if (state === "legacy") return;
  if (state === "suspended") throw new AppError(403, "공개가 제한된 계정이에요. 고객센터에 문의해 주세요.");
  if (state === "paid" || state === "trial" || state === "support") return s.end!;
  if (trial !== POLICY || s.trialAt || s.plan === "paid")
    throw new AppError(
      402,
      "공개하려면 구독이 필요해요. 구독 관리에서 확인해 주세요. 초안은 계속 만들 수 있어요.",
    );
  const end = monthAfter(now);
  record(
    tx,
    uid,
    { plan: "trial", trialAt: now, start: now, end, renew: false, version: s.version },
    uid,
    "무료 구독 시작",
    "",
    { policy: POLICY, start: now, end, price: PRICE, charge: 0, recurringConsent: false },
  );
  return end;
}

function summarize(
  uid: string,
  s: Subscription,
  site?: SiteRecord,
  refund?: Refund,
  agreedAt?: number,
): Summary {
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
    refund,
    estimate:
      paid && s.end! > Date.now() && refund?.paymentId !== s.paymentId
        ? refundAmount(s.start!, s.end!, Date.now())
        : undefined,
  };
}
async function summaries(ids: string[]) {
  if (!ids.length) return [];
  const { db } = admin();
  const [subs, sites, refunds, agreements] = await Promise.all([
    db.getAll(...ids.map(ref)),
    db.getAll(...ids.map((id) => db.doc("sites/" + id)), { fieldMask: ["status", "slug", "accessUntil"] }),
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
export async function directory(search: string, cursor?: string): Promise<Directory> {
  const { auth, db } = admin();
  let users: UserRecord[], next: string | undefined;
  if (search) {
    try {
      const slug = search.startsWith("/")
        ? (await db.doc("slugs/" + search.slice(1)).get()).data()?.ownerId
        : "";
      users = [search.includes("@") ? await auth.getUserByEmail(search) : await auth.getUser(slug || search)];
    } catch (e) {
      if ((e as { code: string }).code !== "auth/user-not-found") throw e;
      users = [];
    }
  } else {
    const page = await auth.listUsers(25, cursor);
    users = page.users;
    next = page.pageToken;
  }
  const items = await summaries(users.map((u) => u.uid));
  const [queue, total, trials, restricted] = await Promise.all([
    db.collection("refundRequests").where("status", "in", ["pending", "approved"]).limit(50).get(),
    db.collection("agreements").count().get(),
    db.collection("subscriptions").where("trialAt", ">", 0).count().get(),
    db.collection("subscriptions").where("suspended", "==", true).count().get(),
  ]);
  const members: Member[] = users.map((u, i) => ({
    ...items[i],
    email: u.email ?? "",
    disabled: u.disabled,
    created: u.metadata.creationTime,
    lastLogin: u.metadata.lastSignInTime || "",
  }));
  if (search && members[0]) {
    const logs = await ref(users[0].uid).collection("events").orderBy("version", "desc").limit(30).get();
    members[0].history = logs.docs.map((d) => {
      const { actor, action, at, note } = d.data();
      return { actor, action, at, note };
    });
  }
  return {
    items: members,
    next,
    queue: queue.docs.map((d) => d.data() as Refund).sort((a, b) => a.requested - b.requested),
    counts: { members: total.data().count, trials: trials.data().count, restricted: restricted.data().count },
  };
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
