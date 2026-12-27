import "server-only";
import { randomUUID } from "node:crypto";
import type { TestAction, TestStage, TestView } from "@/lib/toss-test";
import { admin, AppError } from "./firebase";
import { isOperator } from "./subscriptions";
import {
  issueTestKey,
  removeTestKey,
  testCharge,
  testConfig,
  TestFailure,
  testLookup,
  testRefund,
} from "./toss-test-api";

// Separate from all member, publication and production subscription documents.
type Run = Omit<TestView, "registered" | "cronAt"> & {
  customerKey?: string;
  billingKey?: string;
  paymentKey?: string;
  pendingUntil?: number;
};
const runRef = (uid: string) => admin().db.collection("tossTestRuns").doc(uid);
const heartbeat = () => admin().db.doc("tossTestSystem/cron");
const empty: Run = { stage: "empty", version: 0, updated: null, due: null, orderId: null, error: null };
function conflict(): never {
  throw new AppError(409, "처리 상태가 바뀌었어요. 새로고침 후 다시 확인해 주세요.");
}

async function update(uid: string, change: (s: Run) => Run) {
  if (!isOperator(uid)) throw new AppError(403, "운영 관리자만 이용할 수 있어요.");
  const ref = runRef(uid);
  return admin().db.runTransaction(async (tx) => {
    const before = ((await tx.get(ref)).data() as Run | undefined) ?? empty;
    const next = { ...change(before), version: before.version + 1, updated: Date.now() };
    tx.set(ref, next);
    return next;
  });
}

export async function readTest(uid: string): Promise<TestView> {
  const [snap, cron] = await admin().db.getAll(runRef(uid), heartbeat());
  const s = (snap.data() as Run | undefined) ?? empty;
  const { version, orderId, updated, due, error } = s;
  let stage = s.stage;
  // A terminated function must never cause an automatic repeat charge.
  if (updated && Date.now() - updated > 120000) {
    if (stage === "charging" || stage === "refunding") stage = "unknown";
    if (stage === "removing") stage = "ready";
  }
  return {
    stage,
    version,
    orderId,
    updated,
    due,
    error,
    registered: !!s.billingKey,
    cronAt: cron.data()?.at ?? null,
  };
}

export async function beginTest(uid: string, version: number) {
  const { clientKey } = testConfig();
  const customerKey = randomUUID();
  await update(uid, (s) => {
    if (s.billingKey || s.version !== version) conflict();
    return { ...empty, stage: "registering", customerKey, pendingUntil: Date.now() + 15 * 60000 };
  });
  return { clientKey, customerKey };
}

export async function finishTest(uid: string, customerKey: string, authKey: string) {
  const pending = await update(uid, (s) => {
    if (
      s.stage !== "registering" ||
      s.customerKey !== customerKey ||
      !s.pendingUntil ||
      s.pendingUntil < Date.now()
    )
      throw new AppError(409, "등록 요청이 만료됐어요. 다시 등록해 주세요.");
    return { ...s, pendingUntil: 0 };
  });
  let billingKey: string;
  try {
    billingKey = await issueTestKey(customerKey, authKey);
  } catch (error) {
    const code = error instanceof TestFailure ? error.code : "RESPONSE_UNKNOWN";
    await update(uid, (s) => (s.version === pending.version ? { ...empty, error: code } : conflict()));
    throw new AppError(502, "테스트 카드 등록에 실패했어요. (" + code + ")");
  }
  try {
    await update(uid, (s) =>
      s.version === pending.version ? { ...empty, stage: "ready", customerKey, billingKey } : conflict(),
    );
  } catch (err) {
    if (err instanceof AppError && err.status === 409) await removeTestKey(billingKey);
    throw err;
  }
}

type Action = TestAction | "cron";
const canCharge = (s: TestStage) => s === "ready" || s === "refunded" || s === "failed";
function transition(s: Run, action: Action, version: number): Run {
  if (s.version !== version || !s.billingKey || !s.customerKey) conflict();
  const now = Date.now();
  const stale = !!s.updated && now - s.updated > 120000;
  if (action === "stop" && s.stage === "scheduled") return { ...s, stage: "ready", due: null };
  if (action === "schedule" && canCharge(s.stage)) {
    return {
      ...s,
      stage: "scheduled",
      due: (Math.floor(now / 300000) + 1) * 300000,
      error: null,
      orderId: null,
    };
  }
  if (
    (action === "charge" && canCharge(s.stage)) ||
    (action === "cron" && s.stage === "scheduled" && s.due && s.due <= now)
  ) {
    return { ...s, stage: "charging", due: null, orderId: "mp_test_" + randomUUID(), error: null };
  }
  if (action === "refund" && s.stage === "paid" && s.paymentKey && s.orderId)
    return { ...s, stage: "refunding", error: null };
  if (
    action === "check" &&
    s.orderId &&
    (s.stage === "unknown" || s.stage === "paid" || (stale && ["charging", "refunding"].includes(s.stage)))
  )
    return { ...s, stage: "unknown" };
  if (action === "remove" && (canCharge(s.stage) || (stale && s.stage === "removing")))
    return { ...s, stage: "removing", error: null };
  return conflict();
}

export async function actOnTest(uid: string, action: Action, version: number) {
  testConfig();
  // Claim before external I/O. Manual actions, duplicate callbacks and cron all compete on this version.
  const job = await update(uid, (s) => transition(s, action, version));
  if (action === "schedule" || action === "stop") return;
  const commit = (result: Run) => update(uid, (s) => (job.version === s.version ? result : conflict()));
  let next: Run;
  try {
    if (action === "remove") {
      await removeTestKey(job.billingKey!);
      next = empty;
    } else {
      const payment =
        action === "refund"
          ? await testRefund(job.orderId!, job.paymentKey!)
          : action === "check"
            ? await testLookup(job.orderId!)
            : await testCharge(job.orderId!, job.customerKey!, job.billingKey!);
      next = { ...job, ...payment, error: null };
    }
  } catch (err) {
    const error = err instanceof TestFailure ? err : new TestFailure("RESPONSE_UNKNOWN");
    if (action === "remove" && ["NOT_FOUND_BILLING_KEY", "DELETED_BILLING_KEY"].includes(error.code)) {
      await commit(empty);
      return;
    }
    const stage =
      action === "remove"
        ? "ready"
        : action === "check" || error.uncertain
          ? "unknown"
          : action === "refund"
            ? "paid"
            : "failed";
    await commit({ ...job, error: error.code, stage });
    throw new AppError(502, "토스 테스트 결과를 확인해 주세요. (" + error.code + ")");
  }
  await commit(next);
}

export async function runTestCron() {
  testConfig();
  const at = Date.now();
  const due = await admin()
    .db.collection("tossTestRuns")
    .where("due", ">", 0)
    .where("due", "<=", at)
    .limit(5)
    .get();
  const outcomes = await Promise.allSettled(
    due.docs.map(async (doc) => {
      if (!isOperator(doc.id)) {
        await admin().db.runTransaction(async (tx) => {
          const latest = await tx.get(doc.ref);
          if (latest.get("version") === doc.get("version"))
            tx.update(doc.ref, {
              due: null,
              stage: "ready",
              version: doc.get("version") + 1,
              error: "ADMIN_REMOVED",
            });
        });
        return;
      }
      try {
        await actOnTest(doc.id, "cron", doc.get("version"));
      } catch (e) {
        if (!(e instanceof AppError && e.status === 409)) throw e;
      }
    }),
  );
  const result = { at, due: due.size, failed: outcomes.filter((r) => r.status === "rejected").length };
  await heartbeat().set(result);
  return result;
}
