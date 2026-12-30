import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { admin } from "@/lib/server/firebase";
import { firstChargeDay, FREE_PERIOD, monthAfter, POLICY, PRICE } from "@/lib/subscription";
import { EMPTY_CONTENT } from "@/lib/schema";
import { saveSite, getPublicSite, getSite } from "@/lib/server/sites";
import { duePeriod } from "@/lib/server/billing-cycle";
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
  if (process.env.FIRESTORE_EMULATOR_HOST !== (process.env.MODU_CLOUD_EMULATORS === "1" ? "127.0.0.1:8180" : "127.0.0.1:8080") ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") throw Error("Emulator only");
  process.env.FIREBASE_PROJECT_ID = "demo-woori";
  process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com";
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
  process.env.MODU_TOSS_MODE = "live";
});
const day = 86400000;
const members: string[] = [];
const agreement = { recurring: true, accept: POLICY, monthlyKRW: PRICE } as const;
const enrollment = () => ({ ...agreement, version: 0, subVersion: 0, firstChargeAt: firstChargeDay(Date.now()) });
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
  // Previously registered card without a recurring agreement.
  const customerKey = crypto.randomUUID();
  await db.doc("liveBillingMethods/" + uid).set({ mid: "mock-mid", customerKey, billingKey: "mock-card", version: 2 });
  const schedule = (firstChargeAt: number | null = end) => subscribe(uid, { ...agreement, version: 2, subVersion: 1, firstChargeAt });
  return { uid, end, schedule, pub, customerKey };
}

it("기존 카드를 자동 전환하지 않고 무료 종료 30일 이전의 예약과 재사용을 차단한다", async () => {
  const { uid, schedule, customerKey } = await fixture();
  await expect(finishRegistration(uid, customerKey, "one-use")).rejects.toMatchObject({ status: 409 });
  expect(issueCard).not.toHaveBeenCalled();
  await expect(schedule(null)).rejects.toMatchObject({ status: 409 });
  const longTrial = Date.UTC(new Date().getUTCFullYear() + 1, 0, 2);
  await admin().db.doc("subscriptions/" + uid).update({ trialAt: longTrial, end: monthAfter(longTrial) });
  await expect(schedule(monthAfter(longTrial))).rejects.toMatchObject({ status: 409 });
  await unregister(uid, 2);
  expect(await billingView(uid)).toMatchObject({ registered: false });
  expect(authorizedPayment).not.toHaveBeenCalled();
});

async function newMember() {
  const { auth, db } = admin();
  const uid = crypto.randomUUID();
  members.push(uid);
  await auth.createUser({ uid });
  await agree(uid);
  const slug = "reg-" + uid.slice(0, 8);
  const hero = { id: crypto.randomUUID(), width: 800, height: 600 };
  await db.doc("sites/" + uid + "/media/" + hero.id).set({ state: "ready", image: hero });
  const content = { ...EMPTY_CONTENT, name: "테스트", tagline: "상담", industry: "기타" as const, hero };
  await saveSite(uid, content, 0, undefined, slug);
  const publish = (revision = 1, trial?: string) =>
    saveSite(uid, content, revision, slug, undefined, undefined, false, undefined, trial);
  return { uid, db, slug, publish };
}
it("첫 공개 차단 → 카드 인증으로 30일 무료와 자동결제 동시 시작 → 무료 취소 즉시 비공개", async () => {
  const { uid, db, slug, publish } = await newMember();
  await expect(publish()).rejects.toMatchObject({ status: 402 });
  await expect(publish(1, POLICY)).rejects.toMatchObject({ status: 402 });
  await expect(beginRegistration(uid, { ...enrollment(), monthlyKRW: 19800 })).rejects.toMatchObject({ status: 409 });
  await expect(beginRegistration(uid, { ...enrollment(), monthlyKRW: 0 })).rejects.toMatchObject({ status: 409 });
  await expect(beginRegistration(uid, { ...enrollment(), firstChargeAt: null })).rejects.toMatchObject({ status: 409 });
  const { customerKey } = await beginRegistration(uid, enrollment());
  await expect(finishRegistration(uid, crypto.randomUUID(), "bad")).rejects.toMatchObject({ status: 409 });
  await expect(publish(1, POLICY)).rejects.toMatchObject({ status: 402 });
  const before = Date.now();
  await finishRegistration(uid, customerKey, "one-use");
  await expect(finishRegistration(uid, customerKey, "one-use")).rejects.toMatchObject({ status: 409 });
  expect(issueCard).toHaveBeenCalledTimes(1);
  const summary = await memberSummary(uid);
  expect(summary).toMatchObject({ state: "trial", version: 1, renew: true, live: false, canStart: false });
  expect(summary.start).toBeGreaterThanOrEqual(before);
  expect(summary.end).toBe(summary.start! + FREE_PERIOD);
  const consent = db.doc("billingConsents/" + uid);
  expect((await consent.get()).data()).toMatchObject({
    mode: "live", firstChargeAt: summary.end, checkAt: summary.end, registrationTrial: true, revoked: false,
  });
  expect(await getPublicSite(slug)).toBeNull();
  await publish();
  expect((await getPublicSite(slug))?.accessUntil).toBe(summary.end);
  await change(uid, uid, { action: "cancel", version: summary.version, note: "" });
  expect(await getPublicSite(slug)).toBeNull();
  expect((await getSite(uid)).draft.name).toBe("테스트");
  expect(await memberSummary(uid)).toMatchObject({ state: "cancelled", renew: false, canStart: false });
  expect((await consent.get()).data()).toMatchObject({ revoked: true, due: null, checkAt: null });
  await expect(publish(2, POLICY)).rejects.toMatchObject({ status: 402 });
  await unregister(uid, 2);
  await expect(beginRegistration(uid, { ...enrollment(), version: 3, subVersion: 2 })).rejects.toMatchObject({ status: 409 });
  await runBillingCron();
  expect(authorizedPayment).not.toHaveBeenCalled();
});
it("인증 실패 또는 구독 변경 시 등록과 자동결제를 함께 막는다", async () => {
  const { uid, db } = await newMember();
  const first = await beginRegistration(uid, enrollment());
  vi.mocked(issueCard).mockRejectedValueOnce(new Error("mock failure"));
  await expect(finishRegistration(uid, first.customerKey, "once")).rejects.toMatchObject({ status: 502 });
  const next = await beginRegistration(uid, { ...enrollment(), version: 1 });
  await db.doc("subscriptions/" + uid).set({ version: 1, suspended: true });
  await expect(finishRegistration(uid, next.customerKey, "once")).rejects.toMatchObject({ status: 409 });
  expect((await billingView(uid)).registered).toBe(false);
  expect((await db.doc("billingConsents/" + uid).get()).exists).toBe(false);
  expect(authorizedPayment).not.toHaveBeenCalled();
});
it("기존 등록 카드는 직접 신청한 시점에만 시작하고 해지 후 재등록에는 무료 이용을 반복하지 않는다", async () => {
  const { uid, db } = await newMember();
  await db.doc("liveBillingMethods/" + uid).set({ mid: "mock-mid", customerKey: crypto.randomUUID(),
    billingKey: "mock-card", version: 2 });
  expect(await memberSummary(uid)).toMatchObject({ renew: false, canStart: true });
  await subscribe(uid, { ...enrollment(), version: 2 });
  expect(await memberSummary(uid)).toMatchObject({ renew: true, state: "trial" });
  await change(uid, uid, { action: "cancel", note: "", version: 1 });
  await unregister(uid, 2);
  expect(authorizedPayment).not.toHaveBeenCalled();
  const card = await beginRegistration(uid, { ...agreement, version: 3, subVersion: 2, firstChargeAt: null });
  await finishRegistration(uid, card.customerKey, "second-card");
  expect(await memberSummary(uid)).toMatchObject({ renew: true, state: "paid", live: false });
  expect(authorizedPayment).toHaveBeenCalledTimes(1);
});
it("카드 등록일에서 30일 뒤 첫 승인, 월말에는 첫 유료 결제일을 기준으로 갱신한다", () => {
  const start = Date.parse("2027-01-01T10:00:00+09:00");
  const end = start + FREE_PERIOD;
  expect(firstChargeDay(start)).toBe("2027-01-31");
  const s = { start, trialAt: start, end, renew: true, plan: "trial", version: 1 } as const;
  const c = { uid: "a", acceptedAt: start, firstChargeAt: end, methodRef: "card", monthlyKRW: PRICE,
    policy: POLICY, revoked: false, registrationTrial: true };
  expect(duePeriod("a", s, c, end - 1)).toBeNull();
  expect(duePeriod("a", s, { ...c, monthlyKRW: 19800 }, end)?.amount).toBe(9900);
  for (const monthlyKRW of [0, 9800, 10000, 20000])
    expect(duePeriod("a", s, { ...c, monthlyKRW }, end)).toBeNull();
  const feb = duePeriod("a", s, c, end)!.end;
  expect(feb).toBe(Date.parse("2027-02-28T10:00:00+09:00"));
  expect(duePeriod("a", { ...s, plan: "paid", start: end, end: feb }, c, feb)?.end)
    .toBe(Date.parse("2027-03-31T10:00:00+09:00"));
});
it("유료 기간에 정기결제를 취소하면 환불 없이 기존 종료시각까지 공개하고 추가 청구하지 않는다", async () => {
  const { uid, slug, publish, db } = await newMember();
  const card = await beginRegistration(uid, enrollment());
  await finishRegistration(uid, card.customerKey, "once");
  await publish();
  const due = Date.now() - 1000;
  const start = due - FREE_PERIOD;
  await db.doc("subscriptions/" + uid).update({ trialAt: start, start, end: due });
  await db.doc("billingConsents/" + uid).update({ firstChargeAt: due, acceptedAt: start, due, checkAt: due });
  await db.doc("sites/" + uid).update({ accessUntil: due });
  await db.doc("publicSites/" + slug).update({ accessUntil: due });
  await runBillingCron();
  const paid = await memberSummary(uid);
  expect(paid).toMatchObject({ state: "paid", renew: true, live: true });
  await change(uid, uid, { action: "cancel", version: paid.version, note: "" });
  expect(await memberSummary(uid)).toMatchObject({ state: "paid", renew: false, live: true, end: paid.end });
  expect((await getPublicSite(slug))?.accessUntil).toBe(paid.end);
  expect((await db.doc("billingConsents/" + uid).get()).data()).toMatchObject({ revoked: true, checkAt: null });
  expect((await db.doc("refundRequests/" + uid).get()).exists).toBe(false);
  await db.doc("publicSites/" + slug).update({ accessUntil: Date.now() - 1 });
  expect(await getPublicSite(slug)).toBeNull();
  await runBillingCron();
  expect(authorizedPayment).toHaveBeenCalledTimes(1);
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

it("19,800원 동의 회원도 첫 결제와 갱신은 9,900원으로만 청구한다", async () => {
  const { uid, schedule } = await fixture();
  await schedule();
  const db = admin().db;
  const consent = db.doc("billingConsents/" + uid);
  await consent.update({ monthlyKRW: 19800 });
  for (const paid of [false, true]) {
    await makeDue(uid, paid);
    await runBillingCron();
    const [orderId, card, amount] = vi.mocked(authorizedPayment).mock.calls.at(-1)!;
    expect(card).toBeTruthy();
    expect(amount).toBe(9900);
    expect((await db.doc("billingOrders/" + orderId).get()).get("amount")).toBe(9900);
    expect(await memberSummary(uid)).toMatchObject({ state: "paid", paidAmount: 9900, renew: true });
    expect((await consent.get()).get("monthlyKRW")).toBe(19800);
  }
  expect(authorizedPayment).toHaveBeenCalledTimes(2);
});
it("인하 전에 승인 요청한 주문은 조회로만 복구하고 다음 회차부터 낮은 요금을 쓴다", async () => {
  const { uid, schedule } = await fixture();
  await schedule();
  await makeDue(uid);
  const db = admin().db;
  const permission = db.doc("billingConsents/" + uid);
  const pending = "mp_live_" + crypto.randomUUID();
  const consent = (await permission.get()).data()!;
  delete consent.pendingAmount;
  await permission.set({ ...consent, monthlyKRW: 19800, pending, subVersion: 2 });
  await runBillingCron();
  expect(authorizedPayment).toHaveBeenCalledTimes(1);
  expect(authorizedPayment).toHaveBeenCalledWith(pending, undefined, 19800);
  expect(await memberSummary(uid)).toMatchObject({ paidAmount: 19800, estimate: 19800, renew: true });
  await makeDue(uid, true);
  await runBillingCron();
  expect(vi.mocked(authorizedPayment).mock.calls[1][2]).toBe(9900);
  expect(await memberSummary(uid)).toMatchObject({ paidAmount: 9900, estimate: 9900 });
  expect((await db.doc("billingOrders/" + pending).get()).get("amount")).toBe(19800);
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
  expect(authorizedPayment).toHaveBeenNthCalledWith(2, view.orderId, undefined, 9900);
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
