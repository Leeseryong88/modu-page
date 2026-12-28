import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { admin } from "@/lib/server/firebase";
import { monthAfter } from "@/lib/subscription";
import { agree, change, memberSummary } from "@/lib/server/subscriptions";
import { beginRegistration, billingView, finishRegistration, runBillingCron, subscribe, unregister } from "@/lib/server/live-billing";
import { authorizedPayment, BillingError, issueCard } from "@/lib/server/toss-live-api";

vi.mock("@/lib/server/toss-live-api", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/server/toss-live-api")>(),
  liveConfig: () => ({ mid: "mock-mid", clientKey: "mock-client" }),
  issueCard: vi.fn(async () => "mock-card"),
  authorizedPayment: vi.fn(async () => "mock-receipt"),
  deleteCard: vi.fn(async () => undefined),
}));

beforeAll(() => {
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") throw Error("Emulator only");
  process.env.FIREBASE_PROJECT_ID = "demo-woori";
  process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com";
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
  process.env.MODU_TOSS_MODE = "live";
});
const day = 86400000;
const members: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  for (const uid of members.splice(0)) await admin().db.doc("billingConsents/" + uid).delete();
});
async function fixture(start = Date.now() - 20 * day) {
  const { db, auth } = admin();
  const uid = crypto.randomUUID();
  members.push(uid);
  await auth.createUser({ uid });
  await agree(uid);
  const end = monthAfter(start);
  await db.doc("subscriptions/" + uid).set({ plan: "trial", start, trialAt: start, end, renew: false, version: 1 });
  await db.doc("sites/" + uid).set({ status: "published", slug: uid, accessUntil: end });
  const pub = db.doc("publicSites/" + uid);
  await pub.set({ ownerId: uid, accessUntil: end });
  const { customerKey } = await beginRegistration(uid, 0);
  await expect(finishRegistration(uid, crypto.randomUUID(), "bad")).rejects.toMatchObject({ status: 409 });
  await finishRegistration(uid, customerKey, "one-use");
  const schedule = (firstChargeAt: number | null = end) => subscribe(uid, { version: 2, subVersion: 1, firstChargeAt });
  return { uid, end, schedule, pub, customerKey };
}

it("카드 등록만으로 청구하지 않고 무료 종료 30일 이전의 예약과 재사용을 차단한다", async () => {
  const { uid, schedule, customerKey } = await fixture();
  await expect(finishRegistration(uid, customerKey, "one-use")).rejects.toMatchObject({ status: 409 });
  expect(issueCard).toHaveBeenCalledTimes(1);
  await expect(schedule(null)).rejects.toMatchObject({ status: 409 });
  const longTrial = Date.UTC(new Date().getUTCFullYear() + 1, 0, 2);
  await admin().db.doc("subscriptions/" + uid).update({ trialAt: longTrial, end: monthAfter(longTrial) });
  await expect(schedule(monthAfter(longTrial))).rejects.toMatchObject({ status: 409 });
  await unregister(uid, 2);
  expect(await billingView(uid)).toMatchObject({ registered: false });
  expect(authorizedPayment).not.toHaveBeenCalled();
});

// Backdate the fixture rather than changing the clock used by the emulator's gRPC client.
async function makeDue(uid: string, paid = false) {
  const { db } = admin();
  const target = new Date(Date.now() - 60000 + 9 * 3600000);
  const previous = new Date(target);
  previous.setUTCMonth(previous.getUTCMonth() - (paid ? 2 : 1), 1);
  previous.setUTCDate(Math.min(target.getUTCDate(), 28));
  const trial = previous.getTime() - 9 * 3600000;
  const first = monthAfter(trial);
  const end = target.getTime() - 9 * 3600000;
  // Some dates (e.g. March 31) cannot be obtained by adding one calendar month.
  if (first !== end && !paid) {
    await db.doc("subscriptions/" + uid).update({ plan: "paid" });
  }
  await db.doc("subscriptions/" + uid).update({ trialAt: trial, start: paid ? first : trial, end });
  await db.doc("billingConsents/" + uid).update({ firstChargeAt: first, acceptedAt: first - day, due: end, checkAt: end });
  await db.doc("sites/" + uid).update({ accessUntil: end });
  await db.doc("publicSites/" + uid).update({ accessUntil: end });
}
it("동시 실행 중 주문당 한 번만 승인하고 공개본을 연장하며 해지 후 청구하지 않는다", async () => {
  const { uid, schedule, pub } = await fixture();
  await schedule();
  await expect(schedule()).rejects.toMatchObject({ status: 409 });
  await expect(unregister(uid, 2)).rejects.toMatchObject({ status: 409 });
  await runBillingCron();
  expect(authorizedPayment).not.toHaveBeenCalled();
  await makeDue(uid);
  await Promise.all([runBillingCron(), runBillingCron()]);
  expect(authorizedPayment).toHaveBeenCalledTimes(1);
  const first = await memberSummary(uid);
  expect(first).toMatchObject({ plan: "paid", renew: true, version: 3, liveBilling: true, live: true });
  expect((await pub.get()).get("accessUntil")).toBe(first.end);
  await makeDue(uid, true);
  await runBillingCron();
  expect(authorizedPayment).toHaveBeenCalledTimes(2);
  const next = await memberSummary(uid);
  expect(next).not.toHaveProperty("paymentId");
  expect(next.version).toBe(4);
  await change(uid, uid, { version: next.version, action: "cancel", note: "" });
  await unregister(uid, 2);
  expect((await admin().db.doc("billingConsents/" + uid).get()).get("checkAt")).toBeNull();
  await runBillingCron();
  expect(authorizedPayment).toHaveBeenCalledTimes(2);
});

it("만료 후 즉시 결제 응답 유실 시 동일 주문 조회만 하고 사이트는 자동 공개하지 않는다", async () => {
  const { uid, schedule, pub, end } = await fixture(Date.now() - 45 * day);
  vi.mocked(authorizedPayment).mockRejectedValueOnce(new BillingError("RESPONSE_UNKNOWN"));
  await expect(schedule(null)).rejects.toMatchObject({ status: 502 });
  const view = await billingView(uid);
  expect(view.pending).toBe(true);
  await expect(schedule(null)).rejects.toMatchObject({ status: 409 });
  await admin().db.doc("billingConsents/" + uid).update({ checkAt: Date.now() - 1 });
  await runBillingCron();
  expect(authorizedPayment).toHaveBeenNthCalledWith(2, view.orderId, undefined);
  expect(await memberSummary(uid)).toMatchObject({ state: "paid", renew: true, live: false });
  expect((await pub.get()).get("accessUntil")).toBe(end);
});

it("체험 중 해지 또는 계정 정지 후에는 청구하지 않는다", async () => {
  const a = await fixture();
  const b = await fixture();
  await a.schedule();
  await b.schedule();
  await change(a.uid, a.uid, { action: "cancel", note: "", version: 2 });
  await admin().auth.updateUser(b.uid, { disabled: true });
  await makeDue(b.uid);
  await runBillingCron();
  expect(authorizedPayment).not.toHaveBeenCalled();
  expect((await memberSummary(b.uid)).renew).toBe(false);
});

it("승인 거절된 주문은 다시 요청하지 않는다", async () => {
  const { uid, schedule } = await fixture(Date.now() - 45 * day);
  vi.mocked(authorizedPayment).mockRejectedValueOnce(new BillingError("REJECT_CARD_COMPANY", false));
  await expect(schedule(null)).rejects.toMatchObject({ status: 502 });
  expect(await billingView(uid)).toMatchObject({ pending: false, failed: true });
  await runBillingCron();
  expect(authorizedPayment).toHaveBeenCalledTimes(1);
  expect((await memberSummary(uid)).renew).toBe(false);
});

it("승인 응답 유실 후 30분 넘게 주문이 없으면 중복 승인 없이 중단한다", async () => {
  const { uid, schedule } = await fixture(Date.now() - 45 * day);
  vi.mocked(authorizedPayment).mockRejectedValueOnce(new BillingError("RESPONSE_UNKNOWN"));
  await expect(schedule(null)).rejects.toMatchObject({ status: 502 });
  const consent = admin().db.doc("billingConsents/" + uid);
  for (let i = 0; i < 3; i++) {
    await consent.update({ claimedAt: Date.now() - 31 * 60000, checkAt: Date.now() - 1 });
    vi.mocked(authorizedPayment).mockRejectedValueOnce(new BillingError("NOT_FOUND_PAYMENT", false));
    await runBillingCron();
    expect((await billingView(uid)).pending).toBe(i < 2);
  }
  expect(vi.mocked(authorizedPayment).mock.calls.filter(([, card]) => card)).toHaveLength(1);
});
