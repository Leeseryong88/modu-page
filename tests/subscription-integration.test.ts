import { applyVerifiedPeriod, duePeriod } from "@/lib/server/billing-cycle";
import { addressRequest, changeAddress } from "@/lib/server/site-address";
import { deleteSite } from "@/lib/server/sites";
import { addressChangeInterval } from "@/lib/domains";
import { beforeAll, it, expect } from "vitest";
import { admin } from "@/lib/server/firebase";
import { saveSite, getSite, getPublicSite, unpublishSite, listPublicSites } from "@/lib/server/sites";
import { change, summary, agree, agreement, memberSummary } from "@/lib/server/subscriptions";
import { addNote, directory, overview } from "@/lib/server/operator";
import { operationsReport } from "@/lib/server/operations-report";
import { POLICY, monthAfter } from "@/lib/subscription";
import { EMPTY_CONTENT } from "@/lib/schema";
import { recordVisit } from "@/lib/server/visit-stats";
import { submitInquiry } from "@/lib/server/inquiries";
const operator = "ops-test";
beforeAll(() => {
  if (
    process.env.FIRESTORE_EMULATOR_HOST !== (process.env.MODU_CLOUD_EMULATORS === "1" ? "127.0.0.1:8180" : "127.0.0.1:8080") ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
    process.env.FIREBASE_STORAGE_EMULATOR_HOST !== "127.0.0.1:9199"
  )
    throw Error("Emulator only");
  process.env.FIREBASE_PROJECT_ID = "demo-woori";
  process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com";
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
  process.env.INQUIRY_RATE_LIMIT_SECRET = "local-only-subscription-emulator-fixture";
  process.env.MODU_ADMIN_UIDS = operator;
});
async function fixture() {
  const { db, auth } = admin();
  const uid = crypto.randomUUID(),
    slug = "sub-" + uid.slice(0, 8);
  await auth.createUser({ uid });
  const hero = { id: crypto.randomUUID(), width: 800, height: 600 };
  await db.doc("sites/" + uid + "/media/" + hero.id).set({ state: "ready", image: hero });
  const content = { ...EMPTY_CONTENT, name: "달빛", tagline: "상담", industry: "기타" as const, hero };
  const publish = (v: number, trial?: string) =>
    saveSite(uid, content, v, slug, undefined, undefined, false, undefined, trial);
  return {
    uid,
    slug,
    db,
    content,
    publish,
    sub: db.doc("subscriptions/" + uid),
    owner: db.doc("sites/" + uid),
    pub: db.doc("publicSites/" + slug),
  };
}
it("운영 분석은 전체 회원을 집계하고 승인과 지급 확인만 반영하며 회원 식별 정보를 내보내지 않는다", async () => {
  const totals = async () => {
    const result = await operationsReport(true);
    return {
      accounts: result.current.accounts,
      active: result.current.freeActive,
      amount: result.series.reduce((n, r) => n + r.net, 0),
      paid: result.series.reduce((n, r) => n + r.firstPaid, 0),
      payload: JSON.stringify(result),
    };
  };
  const before = await totals();
  const { uid, db, sub, owner } = await fixture();
  const at = Date.now();
  await Promise.all([
    owner.set({ savedAt: new Date(at).toISOString(), draft: { name: "not-for-export" } }),
    db.doc("billingOrders/mp_live_" + uid).set({ uid, recordedAt: at, amount: 9900, paymentKey: "secret-key" }),
    db.doc("memberTestCheckouts/" + uid).set({ uid, amount: 9900, recordedAt: at }),
    sub.collection("events").add({ at, action: "환불 지급 확인", refund: { status: "settled", amount: 2000, reason: uid } }),
    sub.collection("events").add({ at, action: "환불 승인", refund: { status: "approved", amount: 2000 } }),
  ]);
  const next = await totals();
  expect(next.accounts - before.accounts).toBe(1);
  expect(next.active - before.active).toBe(1);
  expect(next.amount - before.amount).toBe(7900);
  expect(next.paid - before.paid).toBe(1);
  for (const token of [uid, "not-for-export", "secret-key"]) expect(next.payload).not.toContain(token);
});

it("주소 변경은 공개본만 옮기고 기존 QR, 초안, 통계와 구독을 유지한다", async () => {
  const { uid, slug, db, owner, publish, content, sub, pub } = await fixture();
  const site = await publish(0, POLICY);
  const edited = await saveSite(uid, { ...content, name: "공개 전 초안" }, site.revision);
  const before = (await sub.get()).data();
  await pub.update({ statsEnabled: true });
  const next = slug + "-new";
  const change = { from: slug, slug: next, revision: edited.revision };
  await expect(changeAddress(uid, { ...change, slug: "www" })).rejects.toMatchObject({ status: 400 });
  await expect(changeAddress(uid, { ...change, revision: 0 })).rejects.toMatchObject({ status: 409 });
  const result = await changeAddress(uid, change);
  expect((await pub.get()).exists).toBe(false);
  expect((await owner.get()).get("draft.name")).toBe("공개 전 초안");
  const live = await getPublicSite(next);
  expect(live).toMatchObject({ slug: next, content: { name: content.name }, statsEnabled: true,
    publishedAt: site.publishedAt, accessUntil: site.accessUntil });
  expect(await getPublicSite(slug)).toEqual(live);
  expect((await sub.get()).data()).toEqual(before);
  expect((await directory("/" + slug)).items[0].history?.[0].action).toBe("홈페이지 주소 변경");
  const second = { from: next, slug: next + "-two", revision: result.revision };
  await expect(changeAddress(uid, second)).rejects.toMatchObject({ status: 429 });
  await owner.update({ addressChangedAt: Date.now() - addressChangeInterval });
  await changeAddress(uid, second);
  expect((await getPublicSite(slug))?.slug).toBe(second.slug);
  expect((await getPublicSite(next))?.slug).toBe(second.slug);
  await changeAddress(operator, { uid, from: second.slug, slug, reason: "회원 요청 변경" });
  expect((await getPublicSite(second.slug))?.slug).toBe(slug);
  expect((await getPublicSite(next))?.slug).toBe(slug);
  await db.doc("publicSites/" + slug).update({ accessUntil: Date.now() - 1 });
  expect(await getPublicSite(next)).toBeNull();
});

it("다른 회원의 주소와 이전 주소는 가져올 수 없고 비공개·삭제 상태는 모든 링크에서 유지된다", async () => {
  const a = await fixture(), b = await fixture();
  const first = await a.publish(0, POLICY);
  const other = await b.publish(0, POLICY);
  const target = a.slug + "-move";
  const request = { uid: a.uid, from: a.slug, slug: target, reason: "고객 요청" };
  expect(addressRequest.safeParse({ ...request, revision: 1 }).success).toBe(false);
  await expect(changeAddress(b.uid, request)).rejects.toMatchObject({ status: 403 });
  await expect(changeAddress(operator, { ...request, slug: b.slug })).rejects.toMatchObject({ status: 409 });
  await unpublishSite(a.uid, first.revision);
  const moved = await changeAddress(operator, request);
  expect(await getPublicSite(a.slug)).toBeNull();
  expect(await getPublicSite(target)).toBeNull();
  await expect(changeAddress(b.uid, { from: b.slug, slug: a.slug, revision: other.revision }))
    .rejects.toMatchObject({ status: 409 });
  const reactivated = await saveSite(a.uid, a.content, moved.revision, target);
  expect((await getPublicSite(a.slug))?.slug).toBe(target);
  await deleteSite(a.uid, reactivated.revision);
  expect(await getPublicSite(a.slug)).toBeNull();
  expect(await getPublicSite(target)).toBeNull();
  expect((await a.db.doc("slugs/" + a.slug).get()).get("ownerId")).toBe(a.uid);
});

it("두 회원이 동시에 같은 이름으로 바꾸면 한 명만 성공한다", async () => {
  const a = await fixture(), b = await fixture();
  const target = a.slug + "-same";
  const attempts = await Promise.all([a, b].map(async (f) => {
    const site = await f.publish(0, POLICY);
    return { uid: f.uid, from: f.slug, revision: site.revision, slug: target };
  }));
  const results = await Promise.allSettled(attempts.map(({ uid, ...request }) => changeAddress(uid, request)));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await getPublicSite(a.slug))?.ownerId).toBe(a.uid);
  expect((await getPublicSite(b.slug))?.ownerId).toBe(b.uid);
  expect((await getPublicSite(target))?.ownerId).toBe(attempts[results.findIndex((r) => r.status === "fulfilled")].uid);
});

const future = (days: number) => Math.floor((Date.now() + days * 86400000) / 60000) * 60000;
const setEnd = (version: number, end: number, confirmShorten = false) =>
  ({ action: "setEnd", version, end, confirmShorten, note: "운영 기간 조정" }) as const;

it("체험 기한과 공개본·테스트 예약을 함께 변경하고 중복 요청과 잘못된 단축을 막는다", async () => {
  const { uid, db, slug, publish, owner, sub } = await fixture();
  await publish(0, POLICY);
  const initial = await summary(uid);
  const test = db.doc("memberTestCheckouts/" + uid);
  await test.set({ stage: "scheduled", due: initial.end, version: 7 });
  const end = future(60);
  await expect(change(uid, uid, setEnd(1, end))).rejects.toMatchObject({ status: 403 });
  await expect(change(uid, operator, setEnd(1, future(-1)))).rejects.toMatchObject({ status: 400 });
  await change(uid, operator, setEnd(1, end));
  await expect(change(uid, operator, setEnd(1, end))).rejects.toMatchObject({ status: 409 });
  expect(await memberSummary(uid)).toMatchObject({ end, start: initial.start, trialAt: initial.trialAt, state: "trial" });
  expect((await owner.get()).get("accessUntil")).toBe(end);
  expect(await getPublicSite(slug)).toMatchObject({ accessUntil: end });
  expect((await test.get()).data()).toMatchObject({ due: end, stage: "scheduled", version: 8 });
  const earlier = future(7);
  await expect(change(uid, operator, setEnd(2, earlier))).rejects.toMatchObject({ status: 400 });
  expect((await sub.get()).get("version")).toBe(2);
  await change(uid, operator, setEnd(2, earlier, true));
  expect((await test.get()).get("due")).toBe(earlier);
  expect(await getPublicSite(slug)).toMatchObject({ accessUntil: earlier });
  const history = (await directory(uid)).items[0].history;
  expect(history).toContainEqual(expect.objectContaining({
    action: "이용 기간 수정", actor: operator, note: "운영 기간 조정", period: { before: end, after: earlier },
  }));
});

it("이용 기한을 지정해도 만료된 사이트와 비공개 초안은 회원이 다시 공개할 때까지 보이지 않는다", async () => {
  const { uid, slug, owner, pub, publish, sub } = await fixture();
  const end = future(10);
  await change(uid, operator, setEnd(0, end));
  expect(await summary(uid)).toMatchObject({ state: "support", end, live: false, renew: false });
  await publish(0);
  const before = await getSite(uid);
  const old = future(-1);
  await Promise.all([owner.update({ accessUntil: old }), pub.update({ accessUntil: old }), sub.update({ end: old })]);
  await change(uid, operator, setEnd(1, end));
  expect(await getPublicSite(slug)).toBeNull();
  expect(await getSite(uid)).toMatchObject({ status: "private", draft: before.draft });
  await publish(before.revision);
  expect(await getPublicSite(slug)).toMatchObject({ accessUntil: end });
});

it("결제한 기간은 단축하지 않고 추가 지원 기간을 환불액 계산에서 제외한다", async () => {
  const { uid, sub, publish } = await fixture();
  const start = future(-10), paidUntil = future(20);
  await sub.set({ plan: "paid", version: 1, start, end: paidUntil, paymentId: "paid-demo", renew: false });
  await publish(0);
  const initial = await memberSummary(uid);
  await expect(change(uid, operator, setEnd(1, future(8), true))).rejects.toMatchObject({ status: 400 });
  await change(uid, operator, setEnd(1, future(55)));
  expect(await memberSummary(uid)).toMatchObject({ state: "paid", paidUntil, estimate: initial.estimate, start });
  await change(uid, operator, setEnd(2, future(25), true));
  await change(uid, uid, { action: "refund", version: 3, note: "환불 신청" });
  expect((await summary(uid)).refund?.amount).toBe(initial.estimate);
  await expect(change(uid, operator, setEnd(4, future(46)))).rejects.toMatchObject({ status: 409 });
});

it("공개 제한과 다른 소유자의 공개본은 기한 변경으로 덮어쓰지 않는다", async () => {
  const { uid, pub, publish, sub } = await fixture();
  await publish(0, POLICY);
  const changeDate = () => change(uid, operator, setEnd(1, future(40)));
  await sub.update({ suspended: true });
  await expect(changeDate()).rejects.toMatchObject({ status: 409 });
  await sub.update({ suspended: false });
  await pub.update({ ownerId: "someone-else" });
  await expect(changeDate()).rejects.toMatchObject({ status: 409 });
  expect((await sub.get()).get("version")).toBe(1);
});

it("동의는 버전별 한 번만 보존하며 동의만으로 구독을 시작하지 않는다", async () => {
  const { uid } = await fixture();
  await Promise.all([agree(uid), agree(uid)]);
  expect((await agreement(uid).collection("versions").get()).size).toBe(1);
  expect((await summary(uid)).state).toBe("free");
});
it("제작 무료, 최초 공개 성공 때만 시작, 취소 시 즉시 비공개와 초안 보존, 중복 체험 차단", async () => {
  const { uid, content, publish, slug, sub } = await fixture();
  await saveSite(uid, content, 0);
  await expect(publish(1)).rejects.toMatchObject({ status: 402 });
  await expect(publish(0, POLICY)).rejects.toMatchObject({ status: 409 });
  expect((await sub.get()).exists).toBe(false);
  await publish(1, POLICY);
  const started = await summary(uid);
  expect(started.end).toBe(monthAfter(started.trialAt!));
  await publish(2);
  await expect(change(uid, "another", { action: "cancel", version: 1, note: "" })).rejects.toMatchObject({
    status: 403,
  });
  await change(uid, uid, { action: "cancel", version: 1, note: "" });
  expect(await getPublicSite(slug)).toBeNull();
  expect((await getSite(uid)).draft.name).toBe("달빛");
  await expect(publish(3, POLICY)).rejects.toMatchObject({ status: 402 });
  await expect(
    change(uid, uid, { action: "grant", version: 2, days: 1, note: "본인" }),
  ).rejects.toMatchObject({ status: 403 });
  await change(uid, operator, { action: "grant", version: 2, days: 1, note: "장애 지원" });
  expect(await getPublicSite(slug)).toBeNull();
  await publish(3);
  await change(uid, operator, { action: "suspend", version: 3, note: "제한 확인" });
  expect(await getPublicSite(slug)).toBeNull();
  await expect(publish(4)).rejects.toMatchObject({ status: 403 });
  await change(uid, operator, { action: "restore", version: 4, note: "확인 완료" });
  expect(await getPublicSite(slug)).toBeNull();
  await publish(4);
}, 20000);
it("만료 직후 예약 작업 없이 홈·목록·통계·문의 차단", async () => {
  const { uid, publish, slug, pub, owner, sub } = await fixture();
  await publish(0, POLICY);
  const end = Date.now() - 1;
  await Promise.all([
    sub.update({ end }),
    pub.update({ accessUntil: end, statsEnabled: true }),
    owner.update({ accessUntil: end }),
  ]);
  expect(await getPublicSite(slug)).toBeNull();
  expect((await getSite(uid)).status).toBe("private");
  expect((await listPublicSites()).items.some((s) => s.slug === slug)).toBe(false);
  expect(await recordVisit(slug, { view: true, first: true, parts: [], phone: false })).toBe(false);
  await expect(
    submitInquiry(slug, {
      name: "방문자",
      phone: "01012345678",
      kind: "기타 문의",
      region: "",
      message: "상담 희망",
      requestId: crypto.randomUUID(),
      consent: true,
      website: "",
    } as Parameters<typeof submitInquiry>[1]),
  ).rejects.toMatchObject({ status: 404 });
  await expect(publish(1, POLICY)).rejects.toMatchObject({ status: 402 });
});
it("기존 공개본 보호, 비공개 후 재공개에는 구독 필요", async () => {
  const { uid, slug, owner, publish, content } = await fixture();
  await saveSite(uid, content, 0);
  await owner.update({ status: "published", slug, published: content });
  await publish(1);
  expect((await summary(uid)).state).toBe("legacy");
  await unpublishSite(uid, 2);
  await expect(publish(3)).rejects.toMatchObject({ status: 402 });
});
it("서버의 별도 동의와 승인 기록이 있는 경우에만 기간을 연장하고 재처리·해지 뒤 재청구를 막는다", async () => {
  const { uid, slug, publish, sub, pub, owner, db } = await fixture();
  await publish(0, POLICY);
  const start = Date.now() - 32 * 86400000,
    end = monthAfter(start);
  const trial = { plan: "trial" as const, version: 1, start, trialAt: start, end, renew: true };
  const consent = {
    uid,
    acceptedAt: end - 86400000,
    firstChargeAt: end,
    methodRef: "emulator",
    monthlyKRW: 19800,
    policy: POLICY,
    revoked: false,
  };
  expect(duePeriod(uid, trial, consent, end - 1)).toBeNull();
  expect(duePeriod(uid, trial, { ...consent, acceptedAt: end - 31 * 86400000 }, end)).toBeNull();
  expect(duePeriod(uid, trial, { ...consent, revoked: true }, end)).toBeNull();
  await Promise.all([sub.set(trial), pub.update({ accessUntil: end }), owner.update({ accessUntil: end })]);
  const receipt = { orderId: crypto.randomUUID(), amount: 9900, start: end, version: 1 };
  await expect(applyVerifiedPeriod(uid, receipt)).rejects.toMatchObject({ status: 409 });
  await db.doc("billingConsents/" + uid).set(consent);
  // An old agreement can only renew at the lower rate, even if its original amount was higher.
  await expect(applyVerifiedPeriod(uid, { ...receipt, amount: 19800 })).rejects.toMatchObject({ status: 409 });
  await applyVerifiedPeriod(uid, receipt);
  await applyVerifiedPeriod(uid, receipt);
  expect(await summary(uid)).toMatchObject({ version: 2, paidAmount: 9900, estimate: 9900 });
  await expect(applyVerifiedPeriod(uid, { ...receipt, amount: 19800 })).rejects.toMatchObject({ status: 409 });
  expect(await getPublicSite(slug)).not.toBeNull();
  await change(uid, uid, { action: "cancel", version: 2, note: "" });
  expect(duePeriod(uid, (await sub.get()).data() as typeof trial, consent, monthAfter(end))).toBeNull();
  expect(await getPublicSite(slug)).not.toBeNull();
});
it("요금 변경 전 결제액으로 해지·환불 신청·지급 기록을 구분한다", async () => {
  const { uid, slug, sub, publish } = await fixture();
  await sub.set({
    version: 1,
    plan: "paid",
    renew: true,
    paymentId: "example-receipt",
    start: Date.now() - 86400000,
    end: Date.now() + 28 * 86400000,
  });
  await publish(0);
  await change(uid, uid, { action: "cancel", version: 1, note: "" });
  expect((await summary(uid)).renew).toBe(false);
  expect(await getPublicSite(slug)).not.toBeNull();
  await expect(change(uid, uid, { action: "cancel", version: 1, note: "" })).rejects.toMatchObject({
    status: 409,
  });
  await change(uid, uid, { action: "refund", version: 2, note: "환불 요청" });
  const requestId = (await summary(uid)).refund!.id;
  const view = await memberSummary(uid);
  expect(view.paidAmount).toBe(19800);
  expect(view.refund).toMatchObject({ status: "pending", amount: 19800 });
  expect(JSON.stringify(view)).not.toContain(uid);
  expect(view.refund).not.toHaveProperty("paymentId");
  await expect(
    change(uid, operator, { action: "approve", version: 3, requestId, amount: 1, note: "과소 지급" }),
  ).rejects.toMatchObject({ status: 409 });
  await change(uid, operator, { action: "approve", version: 3, requestId, amount: 19800, note: "전액 승인" });
  expect((await summary(uid)).refund?.status).toBe("approved");
  expect(await getPublicSite(slug)).toBeNull();
  await change(uid, operator, { action: "settle", version: 4, requestId, note: "시험용 지급 확인" });
  expect((await summary(uid)).refund?.status).toBe("settled");
});
it("인하 후 회차는 9,900원으로 환불액과 승인 한도를 계산한다", async () => {
  const { uid, sub } = await fixture();
  const start = Date.now() - 10 * 86400000;
  await sub.set({
    version: 1, plan: "paid", renew: true, paymentId: "new-receipt", paidAmount: 9900,
    start, end: start + 30 * 86400000,
  });
  expect(await memberSummary(uid)).toMatchObject({ estimate: 6600, paidAmount: 9900 });
  await change(uid, uid, { action: "refund", version: 1, note: "환불 요청" });
  const request = (await summary(uid)).refund!;
  expect(request).toMatchObject({ paidAmount: 9900, amount: 6600 });
  const approval = { action: "approve" as const, version: 2, requestId: request.id, note: "승인" };
  await expect(change(uid, operator, { ...approval, amount: 9901 })).rejects.toMatchObject({ status: 409 });
  await change(uid, operator, { ...approval, amount: 9900 });
  expect((await summary(uid)).refund).toMatchObject({ status: "approved", amount: 9900 });
});

it("운영 메모는 회원의 이용권 버전과 공개 상태를 변경하지 않고 재시도에도 한 번만 저장된다", async () => {
  const { uid, slug, publish } = await fixture();
  await publish(0, POLICY);
  const before = await memberSummary(uid);
  const id = crypto.randomUUID();
  await expect(addNote(uid, uid, "권한 없음", id)).rejects.toMatchObject({ status: 403 });
  await expect(addNote(operator, operator, "자기 계정", id)).rejects.toMatchObject({ status: 403 });
  await Promise.all([1, 2].map(() => addNote(uid, operator, "상담 완료", id)));
  await expect(addNote(uid, operator, "다른 내용", id)).rejects.toMatchObject({ status: 409 });
  expect(await memberSummary(uid)).toEqual(before);
  const member = (await directory("/" + slug)).items[0];
  expect(member.uid).toBe(uid);
  expect(member.history?.filter((h) => h.action === "내부 메모")).toEqual([
    expect.objectContaining({ actor: operator, note: "상담 완료" }),
  ]);
  expect((await directory("/no-such-account")).items).toEqual([]);
});

it("운영 현황은 기간 경계를 지키고 전체 회원에서 조회한다", async () => {
  const { uid, sub } = await fixture();
  const now = Date.now();
  const before = await overview(now);
  await agree(uid);
  await sub.set({ plan: "support", version: 1, start: now, end: now + 7 * 86400000 });
  const current = await overview(now);
  expect(current.ending).toBe(before.ending + 1);
  expect(current.members).toBe(before.members + 1);
  for (const filter of ["support", "ending", "members"] as const)
    expect((await directory("", undefined, filter)).items.some((m) => m.uid === uid)).toBe(true);
  await sub.update({ end: now, suspended: true });
  expect((await overview(now)).ending).toBe(before.ending);
  expect((await directory("", undefined, "restricted")).items.some((m) => m.uid === uid)).toBe(true);
});

it("환불 순서와 합계는 전체 신청 기준이며 같은 시각의 요청도 빠짐없이 다음 쪽에서 조회한다", async () => {
  const { db, auth } = admin();
  const prefix = "refund-" + crypto.randomUUID();
  const before = await overview();
  const ids = Array.from({ length: 27 }, (_, i) => prefix + "-" + String(i).padStart(2, "0"));
  const batch = db.batch();
  await Promise.all(
    ids.map(async (uid, i) => {
      await auth.createUser({ uid });
      batch.set(db.doc("refundRequests/" + uid), {
        uid,
        paymentId: "example",
        amount: 500,
        id: crypto.randomUUID(),
        reason: "test",
        requested: i === 26 ? 1 : 2,
        status: i === 0 ? "approved" : "pending",
      });
    }),
  );
  await batch.commit();
  try {
    const stats = await overview();
    expect(stats.pending).toBe(before.pending + 26);
    expect(stats.pendingAmount).toBe(before.pendingAmount + 26 * 500);
    expect(stats.approvedAmount).toBe(before.approvedAmount + 500);
    const first = await directory("", undefined, "pending");
    expect(first.items).toHaveLength(25);
    expect(first.items[0].uid).toBe(ids[26]);
    expect(first.next).toBeTruthy();
    await db.doc("refundRequests/" + first.items[24].uid).update({ status: "approved" });
    const second = await directory("", first.next, "pending");
    expect(second.items[0].uid).toBe(ids[25]);
    await expect(directory("", first.next, "approved")).rejects.toMatchObject({ status: 400 });
  } finally {
    const cleanup = db.batch();
    for (const id of ids) cleanup.delete(db.doc("refundRequests/" + id));
    await cleanup.commit();
    await auth.deleteUsers(ids);
  }
});
