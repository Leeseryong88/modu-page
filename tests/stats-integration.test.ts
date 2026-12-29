import { beforeAll, describe, expect, it } from "vitest";
import { admin } from "@/lib/server/firebase";
import { startSite } from "@/lib/server/start-site";
import { getPublicSite, getSite, unpublishSite, deleteSite } from "@/lib/server/sites";
import { recordVisit, setVisitStats, visitSummary } from "@/lib/server/visit-stats";
import { EMPTY_CONTENT, imageIds, type SiteImage } from "@/lib/schema";
import { remainingExamples } from "@/lib/sample-review";

import {saveSite} from "./with-trial";
beforeAll(() => {
  if (
    !process.env.FIRESTORE_EMULATOR_HOST?.startsWith("127.0.0.1:") ||
    !process.env.FIREBASE_STORAGE_EMULATOR_HOST?.startsWith("127.0.0.1:")
  )
    throw new Error("로컬 Firebase 전용");
  process.env.FIREBASE_PROJECT_ID = "demo-woori";
  process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com";
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
  process.env.INQUIRY_RATE_LIMIT_SECRET = "local-only-visit-tests-unrelated-to-deployment";
});
const id = () => crypto.randomUUID().slice(0, 10).replace(/-/g, "");
const identity = { name: "여름의 집", specialty: "숙소", tagline: "해변 근처 작은 집이에요." };
const draft = { ...EMPTY_CONTENT, ...identity, industry: "펜션·숙박" as const, textCover: true };
const visit = { view: true, first: true, phone: false, parts: ["hero" as const, "services" as const] };
async function photo(owner: string, state = "ready", library = true) {
  const image: SiteImage = { id: crypto.randomUUID(), width: 1000, height: 600 };
  await admin()
    .db.doc("sites/" + owner + "/media/" + image.id)
    .set({ state, library, image });
  return image;
}
describe("로그인 뒤 보관함 사진 복원", () => {
  it("내 보관함에서만 사진을 읽고 표지·소개·갤러리에 복사본 없이 저장", async () => {
    const owner = id();
    const photos = await Promise.all([photo(owner), photo(owner), photo(owner)]);
    const ids = photos.map((p) => p.id);
    const started = await startSite(owner, "chef", 0, false, identity, true, ids);
    expect(imageIds(started.draft)).toEqual(ids);
    expect(started.draft.hero).toEqual(photos[0]);
    expect(started.sample).toBeUndefined();
    expect(started.exampleOrigin).toBeUndefined();
    expect(started.published).toBeNull();
    expect(
      (
        await admin()
          .db.collection("sites/" + owner + "/media")
          .get()
      ).size,
    ).toBe(3);
  });
  it("다른 계정·등록 미완료·보관함 외 사진과 중복은 거절하고 기존 초안 보존", async () => {
    const owner = id();
    const saved = await saveSite(owner, draft, 0);
    const own = await photo(owner);
    const cases = [
      [(await photo(id())).id],
      [(await photo(owner, "pending")).id],
      [(await photo(owner, "ready", false)).id],
      [own.id, own.id],
      [crypto.randomUUID()],
    ];
    for (const ids of cases)
      await expect(startSite(owner, "cafe", 1, true, identity, true, ids)).rejects.toMatchObject({
        status: 400,
      });
    expect(await getSite(owner)).toEqual(saved);
  });
  it("맞춤 제작은 사진을 제공하지 않아도 예시 사진과 식별 정보를 복사하지 않음", async () => {
    const owner = id();
    const site = await startSite(owner, "cafe", 0, false, identity, true);
    expect(site.exampleOrigin).toBeUndefined();
    expect(imageIds(site.draft)).toEqual([]);
    expect(remainingExamples(site.draft, site)).toEqual([]);
    expect((await admin().db.collection("sites/" + owner + "/media").get()).empty).toBe(true);
  });
  it("예시 복사 시 식별 정보는 내 기록에만 저장되고 공개본에 포함되지 않음", async () => {
    const owner = id(),
      slug = "review-" + id();
    const site = await startSite(owner, "cafe", 0, false, identity, false);
    expect(site.draft.hero).toBeTruthy();
    expect(site.exampleOrigin?.images).toEqual(imageIds(site.draft));
    expect(remainingExamples(site.draft, site).some((r) => r.path === "hero")).toBe(true);
    const published = await saveSite(owner, site.draft, 1, slug);
    expect(published.sample).toBeUndefined();
    expect(published.exampleOrigin).toEqual(site.exampleOrigin);
    const live = await getPublicSite(slug);
    expect(JSON.stringify(live)).not.toContain("exampleOrigin");
    const back = await startSite(owner, null, 2, true);
    expect(back.exampleOrigin).toBeUndefined();
    expect(await getPublicSite(slug)).toEqual(live);
    const reused = await saveSite(owner, { ...draft, hero: site.draft.hero }, 3);
    expect(reused.exampleOrigin?.images).toEqual([site.draft.hero!.id]);
    expect(remainingExamples(reused.draft, await getSite(owner)).some((r) => r.path === "hero")).toBe(true);
    await expect(
      startSite(owner, "cafe", 4, true, identity, true, [site.draft.hero!.id]),
    ).rejects.toMatchObject({ status: 400 });
    const removed = await saveSite(owner, draft, 4);
    expect(removed.exampleOrigin).toBeUndefined();
  });
});
describe("소유자 선택형 방문 집계", () => {
  it("기본 해제, 소유자만 설정 가능, 공개본과 통계 분리", async () => {
    const owner = id(),
      slug = "views-" + id();
    const saved = await saveSite(owner, draft, 0, slug);
    expect(await recordVisit(slug, visit)).toBe(false);
    await expect(setVisitStats(id(), slug, true)).rejects.toMatchObject({ status: 409 });
    expect((await visitSummary(owner)).enabled).toBe(false);
    await setVisitStats(owner, slug, true);
    expect((await getSite(owner)).revision).toBe(saved.revision);
    const live = await getPublicSite(slug);
    expect(live?.statsEnabled).toBe(true);
    expect(live?.content).toEqual(saved.published);
    expect(await recordVisit(slug, visit)).toBe(true);
    expect(
      await recordVisit(slug, { ...visit, view: false, first: false, phone: true, parts: ["contact"] }),
    ).toBe(true);
    const summary = await visitSummary(owner);
    expect(summary.days.at(-1)).toMatchObject({
      visitors: 1,
      views: 1,
      calls: 0,
      parts: { hero: 1, contact: 1 },
    });
    expect(summary.days[6].parts.services).toBeUndefined();
    expect((await visitSummary(id())).days[6].views).toBe(0);
    expect(await getPublicSite(slug)).toEqual(live);
    expect(
      Object.keys(
        (
          await admin()
            .db.doc("siteStats/" + owner)
            .get()
        ).data()!,
      ),
    ).toEqual(["days"]);
  });
  it("동시 저장과 설정을 분리하고 공개 갱신 뒤에도 유지, 통계를 끄면 집계 중단", async () => {
    const owner = id(),
      slug = "switch-" + id();
    await saveSite(owner, draft, 0, slug);
    const next = { ...draft, name: "공개 전 수정" };
    await Promise.all([saveSite(owner, next, 1), setVisitStats(owner, slug, true)]);
    expect((await getSite(owner)).draft).toEqual(next);
    expect((await getPublicSite(slug))?.content.name).toBe(draft.name);
    await saveSite(owner, next, 2, slug);
    expect((await getPublicSite(slug))?.statsEnabled).toBe(true);
    await Promise.all(Array.from({ length: 3 }, () => recordVisit(slug, visit)));
    expect((await visitSummary(owner)).days[6].views).toBe(3);
    await setVisitStats(owner, slug, false);
    expect(await recordVisit(slug, visit)).toBe(false);
    expect((await visitSummary(owner)).enabled).toBe(false);
  });
  it("비공개 전환·재공개와 소유자가 명시적으로 삭제한 사이트의 통계 정리", async () => {
    const owner = id(),
      slug = "remove-" + id();
    await saveSite(owner, draft, 0, slug);
    await setVisitStats(owner, slug, true);
    await recordVisit(slug, visit);
    await unpublishSite(owner, 1);
    expect(await recordVisit(slug, visit)).toBe(false);
    expect((await visitSummary(owner)).enabled).toBe(false);
    await saveSite(owner, draft, 2, slug);
    expect((await visitSummary(owner)).days[6].views).toBe(1);
    await deleteSite(owner, 3);
    expect(
      (
        await admin()
          .db.doc("siteStats/" + owner)
          .get()
      ).exists,
    ).toBe(false);
  });
});
