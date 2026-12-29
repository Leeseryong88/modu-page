import { beforeAll, describe, expect, it } from "vitest";
import { admin } from "@/lib/server/firebase";
import {
  quoteInput,
  submitQuote,
  listQuotes,
  updateQuote,
  purgeQuotes,
  freshQuotes,
  reportInput,
  urgentReports,
} from "@/lib/server/quotes";
import { reportConsent } from "@/lib/content-policy";
import { quoteDays, quoteConsent } from "@/lib/quotes";

beforeAll(() => {
  if (process.env.FIRESTORE_EMULATOR_HOST !== (process.env.MODU_CLOUD_EMULATORS === "1" ? "127.0.0.1:8180" : "127.0.0.1:8080")) throw Error("Use the local emulator");
  // The pagination and expiry assertions count the entire collection.
  // Use a fresh namespace on the local emulator for every suite instead
  // of reading or clearing records from previous runs.
  const project = "demo-woori-quotes-" + crypto.randomUUID().slice(0, 8);
  Object.assign(process.env, {
    FIREBASE_PROJECT_ID: project,
    FIREBASE_STORAGE_BUCKET: project + ".appspot.com",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    INQUIRY_RATE_LIMIT_SECRET: "local-quote-test-secret-only-123456789",
  });
});
const input = () =>
  quoteInput.parse({
    requestId: crypto.randomUUID(),
    name: "시연 업체",
    contact: crypto.randomUUID() + "@example.test",
    services: ["기능 추가", "개인 도메인 연결"],
    message: "소개 페이지와 예약 기능 제작 요청",
    website: "",
    consent: quoteConsent,
  });
describe("제작 견적", () => {
  it("신규 긴급·권리 신고를 모으고 재발행, 공개 종료, 담당자 처리에 따라 자동 갱신한다", async () => {
    const slug = "ops-" + crypto.randomUUID().slice(0, 12);
    const site = admin().db.doc("publicSites/" + slug);
    const publishedAt = "2026-11-01T01:00:00.000Z";
    await site.set({ slug, publishedAt, content: { name: "운영 확인" } });
    const count = async () => (await urgentReports(Date.now()).count().get()).data().count;
    const before = await count();
    const send = async (reason: string) => {
      const data = reportInput.parse({
        requestId: crypto.randomUUID(), slug, contact: crypto.randomUUID() + "@example.test",
        reason, website: "", consent: reportConsent, message: "사설 토토 회원 모집 문구를 확인해 주세요.",
      });
      await submitQuote(data);
      return data.requestId;
    };
    await send("기타 유해 콘텐츠");
    expect(await count()).toBe(before);
    const urgent = await send("사칭·사기");
    const rights = await send("저작권·상표권 침해");
    expect(await count()).toBe(before + 2);
    const read = async () => (await listQuotes({ action: "quotes", reports: true, stage: "priority" }))
      .items.filter((q) => q.report?.slug === slug);
    const first = await read();
    expect(first).toHaveLength(2);
    expect(first.find((q) => q.id === rights)?.report).toMatchObject({ priority: "권리 확인", current: "same" });
    expect(first.find((q) => q.id === urgent)?.report?.signal).toBeUndefined();
    await site.update({publishedAt: "2026-11-02T01:00:00.000Z", content: { name: "사설 토토 회원 모집" }});
    const hit = await send("기타 유해 콘텐츠");
    const updated = await read();
    expect(updated.find((q) => q.id === rights)?.report?.current).toBe("changed");
    expect(updated.find((q) => q.id === hit)?.report?.signal).toBe("불법 도박 모집");
    await updateQuote("test-admin", {action: "updateQuote", reports: true, id: hit, stage: "consulting", note: "검토 시작", revision: 1});
    expect(await count()).toBe(before + 2);
    expect((await site.get()).exists).toBe(true);
    await site.update({ accessUntil: Date.now() - 1000 });
    expect((await read())[0].report?.current).toBe("unavailable");
  });
  it("필수 항목과 동의, 연락처, 허용하지 않은 값 검사", () => {
    for (const invalid of [
      { contact: "123" },
      { contact: "bad@host" },
      { contact: "bad@host.com?cc=foo" },
      { contact: "hello" },
      { name: " " },
      { services: [] },
      { services: ["기타"] },
      { stage: "closed" },
      { consent: false },
      { website: "url" },
      { message: "    " },
    ])
      expect(quoteInput.safeParse({ ...input(), ...invalid }).success).toBe(false);
    expect(quoteInput.safeParse({ ...input(), contact: "02-123-4567" }).success).toBe(true);
  });
  it("재전송 중복과 반복 접수 방지, 관리자 목록과 상태별 집계", async () => {
    const data = input();
    const before = (await freshQuotes(Date.now()).count().get()).data().count;
    await Promise.all([submitQuote(data), submitQuote(data)]);
    expect((await freshQuotes(Date.now()).count().get()).data().count).toBe(before + 1);
    await expect(submitQuote({ ...data, message: "다른 요청이 들어 왔습니다" })).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      submitQuote({ ...data, requestId: crypto.randomUUID(), contact: data.contact.toUpperCase() }),
    ).rejects.toMatchObject({ status: 429 });
    const current = (await listQuotes({ action: "quotes", stage: "new" })).items.find(
      (q) => q.id === data.requestId,
    )!;
    expect(current.contact).toBe(data.contact);
    expect(current).not.toHaveProperty("consentAt");
    const change = {
      id: current.id,
      revision: 1,
      stage: "consulting",
      note: "화요일 회신",
      action: "updateQuote",
    } as const;
    await updateQuote("test-admin", change);
    await expect(updateQuote("test-admin", change)).rejects.toMatchObject({ status: 409 });
    expect(
      (await listQuotes({ action: "quotes", stage: "consulting" })).items.find((q) => q.id === current.id),
    ).toMatchObject({ note: change.note, revision: 2 });
    expect((await freshQuotes(Date.now()).count().get()).data().count).toBe(before);
  });
  it("새 문의 21건을 페이지 구분하고 기한이 지난 문의와 제한 기록만 정리", async () => {
    const db = admin().db;
    const row = input(),
      now = Date.now(),
      day = 86400000,
      old = now - (quoteDays + 1) * day;
    const expired = db.collection("quoteRequests").doc(crypto.randomUUID());
    const stale = db.collection("quoteLimits").doc(crypto.randomUUID());
    const batch = db.batch();
    batch.set(expired, { id: expired.id, createdAt: old, byStage: { new: old } });
    batch.set(stale, { lastAt: old });
    for (let i = 0; i < 21; i++) {
      const ref = db.collection("quoteRequests").doc(crypto.randomUUID());
      batch.set(ref, {
        ...row,
        id: ref.id,
        stage: "new",
        note: "",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        byStage: { new: now },
      });
    }
    await batch.commit();
    const first = await listQuotes({ action: "quotes", stage: "new" });
    expect(first.items).toHaveLength(20);
    const second = await listQuotes({ action: "quotes", stage: "new", cursor: first.next });
    expect(new Set([...first.items, ...second.items].map((q) => q.id)).size).toBe(21);
    await expect(purgeQuotes(now)).resolves.toEqual({ expired: 1, limits: 1 });
    expect((await expired.get()).exists).toBe(false);
    expect((await stale.get()).exists).toBe(false);
    expect((await freshQuotes(now).count().get()).data().count).toBe(21);
  });
});
