import { beforeAll, describe, it, expect } from "vitest";
import { startSite } from "@/lib/server/start-site";
import { readVersion } from "@/lib/server/versions";
import { commitSite, deleteSite, getPublicSite, getSite } from "@/lib/server/sites";
import { confirmExamples, pendingExamples, remainingExamples } from "@/lib/sample-review";
import { visitStep } from "@/lib/editor-guide";
import { createObject } from "@/lib/canvas-objects";
import { markForRemoval } from "@/lib/section-edit";
import { EMPTY_CONTENT, imageIds } from "@/lib/schema";
import { resolveTemplate } from "@/lib/template-catalog";
import { POLICY } from "@/lib/subscription";
import { CONTENT_POLICY } from "@/lib/content-policy";
import { visitorView } from "@/lib/visitor-view";

beforeAll(() => {
  if (
    !/^127\.0\.0\.1:8(0|1)80$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "") ||
    process.env.FIREBASE_STORAGE_EMULATOR_HOST !== "127.0.0.1:9199"
  )
    throw new Error("이 테스트는 로컬 Firebase Emulator에서만 실행합니다.");
  process.env.FIREBASE_PROJECT_ID = "demo-woori";
  process.env.FIREBASE_STORAGE_BUCKET = "demo-woori.appspot.com";
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true";
});

describe("기존 문서와 자유편집 초안의 공개", () => {
  it("명시적으로 확인한 이번 요청에서만 예시 정보와 비어 있는 소개를 그대로 공개한다", async () => {
    const uid = "owner-" + crypto.randomUUID();
    const slug = "as-is-" + crypto.randomUUID().slice(0, 7);
    try {
      const first = await startSite(uid, null, 0, false, undefined, false, [], {kind:"example",slug:"moving"});
      const draft = {...first.draft, tagline:""};
      const publish = {publishSlug:slug,trial:POLICY,guide:first.guide};
      await expect(commitSite(uid,draft,first.revision,{...publish,publishAsIs:true})).rejects.toMatchObject({status:400});
      await expect(commitSite(uid,draft,first.revision,{...publish,rights:CONTENT_POLICY})).rejects.toMatchObject({status:400});
      expect(await getPublicSite(slug)).toBeNull();
      const saved = await commitSite(uid,draft,first.revision,{...publish,rights:CONTENT_POLICY,publishAsIs:true});
      expect(saved.draft).toEqual(draft);
      const live = (await getPublicSite(slug))!;
      expect(live.content).toEqual(draft);
      expect(live.exampleFields).toContain("contact.phone");
      expect(visitorView(live.content,live.exampleFields)).toMatchObject({phone:"",kakao:""});
      expect(live).not.toHaveProperty("guide");
      expect(live).not.toHaveProperty("exampleOrigin");
      await expect(commitSite(uid,draft,saved.revision,{publishSlug:slug,rights:CONTENT_POLICY})).rejects.toMatchObject({status:400});
      await expect(commitSite(uid,draft,first.revision,{publishSlug:slug,rights:CONTENT_POLICY,publishAsIs:true})).rejects.toMatchObject({status:409});
      expect(await getPublicSite(slug)).toEqual(live);
    } finally {
      await deleteSite(uid, (await getSite(uid)).revision);
    }
  },60000);
  it("기존 초안의 글상자에 붙인 예시 연락처는 안내 기록이 없어도 공개를 막고 원본을 보존한다", async () => {
    const uid = "owner-" + crypto.randomUUID();
    const slug = "box-" + crypto.randomUUID().slice(0, 7);
    const content = {
      ...EMPTY_CONTENT,
      name: "작은 공방",
      industry: "기타" as const,
      tagline: "튼튼한 도자기를 빚어요",
      textCover: true,
    };
    const original = await commitSite(uid, content, 0, {});
    try {
      expect(original.guide).toBeUndefined();
      const item = createObject("hero", { width: 800, height: 600 }, { x: 20, y: 30 });
      const phone = resolveTemplate({ kind: "example", slug: "moving" })!.content.phone;
      const objects = [{ ...item, text: "수업 문의\n" + phone }];
      await expect(
        commitSite(uid, { ...content, objects }, original.revision, { publishSlug: slug, trial: POLICY }),
      ).rejects.toThrow("예시 정보");
      expect(await getSite(uid)).toEqual(original);
      expect(await getPublicSite(slug)).toBeNull();
      const safe = [{ ...item, text: "수업 소식은 매주 월요일에 올려요." }];
      const published = await commitSite(uid, { ...content, objects: safe }, original.revision, {
        publishSlug: slug,
        trial: POLICY,
      });
      expect(published.published?.objects).toEqual(safe);
      expect((await getPublicSite(slug))?.content.objects).toEqual(safe);
    } finally {
      await deleteSite(uid, (await getSite(uid)).revision);
    }
  }, 60000);
  it("결제 전 초안에는 삭제 내용을 남기고, 새 사진의 소유권과 공개 성공을 확인한 뒤에만 제거", async () => {
    const uid = "owner-" + crypto.randomUUID();
    const slug = "staged-" + crypto.randomUUID().slice(0, 7);
    const template = { kind: "example", slug: "trainer" } as const;
    const site = await startSite(uid, null, 0, false, undefined, false, [], template);
    try {
      const bounds = { width: 920, height: 430 };
      const position = { x: 68, y: 32 };
      const picture = createObject("hero", bounds, position, site.draft.hero!);
      const removed = createObject("reviews", bounds, position);
      expect(site.draft.reviews?.length).toBeGreaterThan(0);
      expect(picture.type).toBe("image");
      const draft = markForRemoval({ ...site.draft, objects: [picture, removed] }, "reviews");
      const guide = visitStep(site.guide!, "review");
      const stored = await commitSite(uid, draft, site.revision, { guide });
      expect(stored.draft.reviews).toEqual(site.draft.reviews);
      expect(stored.draft.objects).toEqual([picture, removed]);
      const unowned = createObject("hero", bounds, position, {
        ...site.draft.hero!,
        id: crypto.randomUUID(),
      });
      await expect(
        commitSite(uid, { ...draft, objects: [unowned] }, stored.revision, { guide }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        commitSite(uid, draft, stored.revision, { publishSlug: slug, trial: POLICY }),
      ).rejects.toThrow("예시 정보");
      expect(await getSite(uid)).toEqual(stored);
      expect(await getPublicSite(slug)).toBeNull();
      const kept = confirmExamples([], remainingExamples(draft, stored), true);
      const saved = await commitSite(uid, draft, stored.revision, { guide: { ...guide, kept } });
      // The server receives an intact draft during checkout, without a separate client-side projection.
      const result = await commitSite(uid, saved.draft, saved.revision, { publishSlug: slug, trial: POLICY });
      for (const copy of [result.draft, result.published, (await getPublicSite(slug))?.content]) {
        expect(copy?.reviews?.length ?? 0).toBe(0);
        expect(copy?.navigation?.pendingRemoval).toBeUndefined();
        expect(copy?.objects).toEqual([picture]);
        expect(copy?.projects).toEqual(site.draft.projects);
      }
      expect(result.exampleOrigin?.baseline?.reviews).toEqual(site.draft.reviews);
    } finally {
      await deleteSite(uid, (await getSite(uid)).revision);
    }
  }, 60000);
  it("편집 중 다른 필드·사진을 유지하고, 교체 전 버전과 공개본을 보호", async () => {
    const uid = "owner-" + crypto.randomUUID();
    const slug = "studio-" + crypto.randomUUID().slice(0, 6);
    const template = { kind: "industry", title: "영어학원", specialty: "영어 강사" } as const;
    const source = resolveTemplate(template)!;
    const start = await startSite(uid, null, 0, false, undefined, false, [], template);
    expect(start.draft.navigation).toEqual(source.content.navigation);
    expect(start.draft.layout).toEqual(source.content.layout);
    expect(start.draft.about).toBe(source.content.about);
    expect(start.exampleOrigin?.baseline).toEqual(start.draft);
    expect(start.draft.schedule![0].id).not.toBe(source.content.schedule![0].id);
    expect(start.guide).toMatchObject({mode:"free", current:"hero"});
    expect(imageIds(start.draft)).toHaveLength(imageIds(source.content).length);
    expect(imageIds(start.draft).some((id) => imageIds(source.content).includes(id))).toBe(false);
    const guide = visitStep(start.guide!, "menu", "done");
    const draft = { ...start.draft, name: "라온 영어" };
    const writeId = crypto.randomUUID();
    const next = await commitSite(uid, draft, start.revision, { guide, writeId });
    const loaded = await getSite(uid);
    expect(loaded.draft).toEqual(draft);
    expect(loaded.guide).toEqual(guide);
    expect(loaded.lastDraftWrite).toBe(writeId);
    await expect(commitSite(uid, draft, start.revision, { writeId })).rejects.toMatchObject({ status: 409 });
    expect(loaded.exampleOrigin?.baseline?.name).toBe(start.draft.name);
    await expect(commitSite(uid, draft, start.revision, {})).rejects.toMatchObject({ status: 409 });
    await expect(commitSite(crypto.randomUUID(), draft, 0, {})).rejects.toMatchObject({ status: 400 });
    await expect(commitSite(uid, draft, next.revision, { publishSlug: slug, trial: POLICY })).rejects.toThrow(
      "예시 정보",
    );
    const kept = confirmExamples([], remainingExamples(draft, next), true);
    const published = await commitSite(uid, draft, next.revision, {
      publishSlug: slug,
      trial: POLICY,
      guide: { ...guide, kept },
    });
    const live = await getPublicSite(slug);
    expect(live?.content).toEqual(draft);
    expect(live).not.toHaveProperty("guide");
    expect(live).not.toHaveProperty("lastDraftWrite");
    expect(published).not.toHaveProperty("lastDraftWrite");
    expect(live).not.toHaveProperty("exampleOrigin");
    const choice = { kind: "example", slug: "moving" } as const;
    await expect(
      startSite(uid, null, published.revision, false, undefined, false, [], choice),
    ).rejects.toMatchObject({ status: 409 });
    const replaced = await startSite(uid, null, published.revision, true, undefined, false, [], choice);
    expect(replaced.guide?.kept).toEqual([]);
    expect(replaced.published).toEqual(draft);
    const old = await readVersion(uid, replaced.versions![0].id);
    expect(old.guide).toEqual(published.guide);
    expect(old.exampleOrigin).toEqual(published.exampleOrigin);
    expect(old.draft).toEqual(published.draft);
    const entries = remainingExamples(replaced.draft, replaced);
    const attempted = confirmExamples([], entries, true);
    expect(pendingExamples(entries, attempted).map((item) => item.path)).toEqual(["phone", "kakao"]);
    await expect(
      commitSite(uid, replaced.draft, replaced.revision, {
        publishSlug: slug,
        guide: { ...replaced.guide!, kept: attempted },
      }),
    ).rejects.toThrow("예시 정보");
    expect((await getPublicSite(slug))?.content).toEqual(draft);
    const restored = await commitSite(uid, old.draft, replaced.revision, { restore: old });
    expect(restored.draft).toEqual(draft);
    expect(restored.exampleOrigin).toEqual(published.exampleOrigin);
    expect(restored.guide).toEqual(published.guide);
    // A downloaded file or pasted field from the previous template must
    // not carry its demo contact into this otherwise approved draft.
    for (const fromFile of [
      { phone: replaced.draft.phone },
      { kakao: replaced.draft.kakao },
      { reviews: resolveTemplate({ kind: "example", slug: "trainer" })!.content.reviews },
    ]) {
      await expect(
        commitSite(uid, { ...restored.draft, ...fromFile }, restored.revision, {
          publishSlug: slug,
          guide: restored.guide,
        }),
      ).rejects.toThrow("예시 정보");
      expect(await getSite(uid)).toEqual(restored);
      expect((await getPublicSite(slug))?.content).toEqual(draft);
    }
    await deleteSite(uid, restored.revision);
  }, 60000);
});
