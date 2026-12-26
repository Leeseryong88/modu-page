import { describe, it, expect, beforeAll } from "vitest";
import { contentSchema, imageIds, publishIssues, type SiteImage, EMPTY_CONTENT } from "@/lib/schema";
import { startContent, starters } from "@/lib/starter";
import { getExample } from "@/lib/examples";
import { recipes, matchRecipe } from "@/lib/site-recipes";
import { recommendedCover, planPhotos, startWithPhotos, START_PHOTO_LIMIT } from "@/lib/photo-plan";
import { remainingExamples } from "@/lib/sample-review";
import { applyStudioDesign, navigationFor, sectionOrder, onlyVisible } from "@/lib/site-structure";
import { insertSection, toggleSection, photoCount } from "@/lib/section-edit";
import { polishDesign } from "@/lib/design-assist";
import { addVisit, koreaDate, koreaDayStart, lastWeek } from "@/lib/visit-stats";
import { viewPermit, validPermit } from "@/lib/server/view-permit";

const image = (w = 1500, h = 800): SiteImage => ({ id: crypto.randomUUID(), width: w, height: h });
const example = getExample("trainer")!;
const sample = () => contentSchema.parse(startContent(example, undefined, true));
const identity = { name: "오늘의 정원", specialty: "꽃집", tagline: "계절을 담아요." };
const start = () => startContent(example, identity, true);
const options = { samples: [], replace: false, useServices: false };
describe("업종과 내 사진으로 시작", () => {
  for (const recipe of recipes)
    it(recipe.title + "용 추천과 한 페이지 구성", () => {
      const selected = starters.find((row) => row.design.id === recipe.design);
      expect(selected).toBeDefined();
      const c = contentSchema.parse(
        startContent(selected!.example, { ...identity, specialty: recipe.title }, true),
      );
      expect(c.navigation?.mode).toBe("scroll");
      expect(c.industry).toBe(recipe.industry);
      expect(sectionOrder(c).slice(0, recipe.order.length)).toEqual(recipe.order);
      expect(new Set(sectionOrder(c)).size).toBe(sectionOrder(c).length);
      expect([c.phone, c.kakao, c.address, c.region, c.hours].join("")).toBe("");
      expect(c.reviews).toEqual([]);
      expect(c.services).toEqual([]);
      expect(c.career).toEqual([]);
      expect(c.schedule).toEqual([]);
    });
  it("업종 띄어쓰기와 비어 있는 업종", () => {
    expect(matchRecipe("  사진 작가 ")?.title).toBe("사진작가");
    expect(matchRecipe("")).toBeUndefined();
    expect(matchRecipe("프리다이빙 강사")?.design).toBe("ocean");
    expect(matchRecipe("공간 디자인")?.title).toBe("인테리어");
  });
  it("구체적인 업종과 직업으로 시작했을 때 소개와 문의 문구가 일치", () => {
    const workshop = startContent(example, { ...identity, specialty: "작은 도자기 공방" }, true);
    expect(workshop.industry).toBe("공방");
    expect(workshop.headings?.aboutTitle).toBe("공방 소개");
    const photographer = startContent(example, { ...identity, specialty: "웨딩 사진작가" }, true);
    expect(photographer.headings?.contactTitle).toBe("촬영 문의");
    expect(photographer.headings?.aboutTitle).toBe("작가 소개");
    expect(photographer.specialty).toBe("웨딩 사진작가");
  });
  it("개인 작가의 직업을 공방이나 주문 접수로 해석하지 않음", () => {
    for (const specialty of ["도예가", "섬유 공예가", "도자기 작가", "디자이너 작업실"]) {
      const own = startContent(example, { ...identity, specialty }, true);
      expect(own.industry).toBe("기타");
      expect(own.headings?.aboutTitle).toBe(specialty);
      expect(own.navigation?.names.contact).not.toBe("주문 문의");
    }
    expect(matchRecipe("도예 작업실")?.industry).toBe("공방");
  });
  it("가로 표지를 추천해도 명시적 첫 선택 우선", () => {
    const collection = [image(400, 890), image(1050, 750), image()];
    expect(recommendedCover(collection)).toBe(collection[1]);
    const c = startWithPhotos(start(), collection);
    expect(c.hero).toEqual(collection[0]);
    expect(c.sectionPhotos?.about).toEqual(collection[1]);
    expect(c.projects[0].image).toEqual(collection[2]);
    expect(imageIds(c)).toEqual(collection.map((row) => row.id));
    expect(publishIssues(contentSchema.parse(c))).toEqual([]);
    expect(c.sharing).toEqual({});
  });
  it.each([1, 2, 3, START_PHOTO_LIMIT])("%i장에 샘플 사진과 경력이 남지 않음", (total) => {
    const input = Array.from({ length: total }, () => image());
    const c = contentSchema.parse(startWithPhotos(start(), input));
    expect(imageIds(c).sort()).toEqual(input.map((row) => row.id).sort());
    expect(c.career).toEqual([]);
    expect(c.reviews).toEqual([]);
    expect(publishIssues(c)).toEqual([]);
  });
  it("사진과 디자인 변경이 원래 템플릿에 영향 없음", () => {
    const original = structuredClone(example);
    const c = startWithPhotos(start(), [image(), image(), image()]);
    for (const { design } of starters) expect(imageIds(applyStudioDesign(c, design))).toEqual(imageIds(c));
    expect(example).toEqual(original);
  });
});
describe("수정 전 사진 배치와 다듬기", () => {
  it("세로 소개와 가로 표지, 빈 영역을 먼저 채움", () => {
    const c = sample(),
      saved = structuredClone(c),
      landscape = image(),
      portrait = image(700, 1300),
      extra = image(720, 740);
    const result = planPhotos(c, [portrait, landscape, extra, extra], { ...options, samples: imageIds(c) });
    expect(result.placements).toHaveLength(3);
    expect(result.content.hero).toEqual(landscape);
    expect(result.content.sectionPhotos?.about).toEqual(portrait);
    expect(result.content.projects[0].image).toEqual(extra);
    expect(result.content.projects[0].title).toBe(c.projects[0].title);
    expect(result.content.services).toEqual(c.services);
    expect(c).toEqual(saved);
    contentSchema.parse(result.content);
  });
  it("직접 지정한 표지·소개 사진과 숨긴 영역은 기본적으로 보호", () => {
    const original = startWithPhotos(start(), [image(), image(), image()]);
    const c = toggleSection(original, "projects");
    const result = planPhotos(c, [image(), image()], options);
    expect(result.unused).toBe(2);
    expect(result.content).toEqual(c);
    const swap = planPhotos(c, [image(), image()], { ...options, replace: true });
    expect(swap.content.projects).toEqual(original.projects);
    expect(swap.content.hero).not.toEqual(c.hero);
    expect(swap.content.sectionPhotos).not.toEqual(c.sectionPhotos);
    expect(swap.content.navigation).toEqual(c.navigation);
  });
  it("서비스 사진은 요청한 경우에만 적용", () => {
    const c = sample();
    c.services = c.services.map((row) => ({ ...row, image: null }));
    c.sectionPhotos = { about: image() };
    const plan = planPhotos(c, [image(), image()], { ...options, useServices: true });
    expect(plan.content.services[0].image).toBeTruthy();
    expect(plan.content.projects).toHaveLength(c.projects.length + 1);
  });
  it("복제한 영역을 포함해서 60장 제한", () => {
    const c = startWithPhotos(
      start(),
      Array.from({ length: 32 }, () => image()),
    );
    const x = insertSection(c, "projects", "projects", "projects");
    const result = planPhotos(x.content, [image(), image()], options);
    expect(photoCount(result.content)).toBe(60);
    expect(result.unused).toBe(2);
  });
  it("글자와 화면 비율에 따라 다듬고 사용자 자료 및 수동 사진 보존", () => {
    const c = sample();
    c.name = "꽃과 식물이 가득한 우리들의 작은 작업실";
    c.layout = { ...c.layout, top: "cinema" };
    c.sectionPhotos = { about: image() };
    c.projects[0].image = image(700, 1700);
    c.projects[1].image = image();
    const copy = structuredClone(c);
    const result = polishDesign(c);
    expect(result.content.finish).toMatchObject({ shade: true, longTitle: true });
    expect(result.content.gallery).toBe("masonry");
    expect(imageIds(result.content)).toEqual(imageIds(c));
    expect(result.content.projects).toEqual(c.projects);
    expect(result.content.sectionPhotos?.about).toEqual(c.sectionPhotos.about);
    expect(c).toEqual(copy);
    expect(polishDesign(contentSchema.parse(result.content)).notes).toEqual([]);
  });
  it("기존 비공개 영역은 그대로 유지", () => {
    const hidden = toggleSection(sample(), "about");
    expect(polishDesign(hidden).content.aboutLayout).toBe(hidden.aboutLayout);
    expect(onlyVisible(polishDesign(hidden).content).about).toBe("");
  });
});
describe("공개 전 확인", () => {
  it("숨겨진 예시는 건너뛰고 복제한 영역은 별도로 추적", () => {
    const c = sample();
    const origin = { exampleOrigin: { slug: example.slug, personalized: false, images: imageIds(c) } };
    const { content, id } = insertSection(c, "projects", "projects", "projects");
    const result = remainingExamples(toggleSection(content, "projects"), origin);
    expect(result.some((row) => row.part === "projects")).toBe(false);
    expect(result.some((row) => row.part === id && row.path === "projects.0.image")).toBe(true);
    expect(result.some((row) => row.part === id && row.path === "projects.0.title")).toBe(true);
    expect(result.some((row) => row.part === "hero" && row.path === "name")).toBe(true);
  });
  it("예시를 쓰지 않고 시작해도 보관함에서 재사용한 예시 사진을 표시", () => {
    const c = sample();
    const origin = { exampleOrigin: { personalized: true, images: [c.hero!.id] } };
    expect(remainingExamples(c, origin)).toMatchObject([{ path: "hero" }]);
  });
  it("사진 위치가 바뀌거나 글을 바꾼 뒤에도 추적", () => {
    const c = sample();
    const origin = { exampleOrigin: { slug: example.slug, personalized: false, images: imageIds(c) } };
    c.name = "새 상호";
    c.hero = image();
    c.services = c.services.slice().reverse();
    const result = remainingExamples(c, origin);
    expect(result.find((x) => x.path === "name" || x.path === "hero")).toBeUndefined();
    expect(result.find((x) => x.path === "services.0.title")?.text).toBe(c.services[0].title);
  });
  it("이전 초안이나 이름이 우연히 일치하는 경우 내 사진은 예시로 간주하지 않음", () => {
    const c = sample();
    expect(remainingExamples(c, { sample: example.slug }).some((row) => row.image)).toBe(false);
    expect(
      remainingExamples(c, { exampleOrigin: { slug: example.slug, personalized: true, images: [] } }),
    ).toEqual([]);
    expect(remainingExamples(c, {})).toEqual([]);
    expect(remainingExamples(c, {}, [c.hero!.id])).toMatchObject([{ path: "hero" }]);
    expect(navigationFor(EMPTY_CONTENT).mode).toBe("scroll");
  });
});
describe("집계 단위", () => {
  const midnight = Date.UTC(2026, 11, 28, 15);
  it("자정은 한국 시간 기준", () => {
    expect(koreaDate(midnight - 1)).toBe("2026-12-28");
    expect(koreaDate(midnight)).toBe("2026-12-29");
    expect(koreaDayStart(midnight + 2000)).toBe(new Date(midnight).toISOString());
  });
  it("집계에는 일별 카운트와 고정된 영역 분류만 남김", () => {
    const first = addVisit(
      [],
      { view: true, first: true, phone: true, parts: ["hero", "about", "about"] },
      midnight,
    );
    const next = addVisit(first, { view: true, first: false, phone: false, parts: ["hero"] }, midnight);
    expect(next[6]).toEqual({
      day: "2026-12-29",
      visitors: 1,
      views: 2,
      calls: 1,
      parts: { hero: 2, about: 1 },
    });
    expect(first[6].views).toBe(1);
    expect(lastWeek(next, midnight + 7 * 86400000).every((row) => row.views === 0)).toBe(true);
  });
  beforeAll(() => {
    process.env.INQUIRY_RATE_LIMIT_SECRET = "local-only-visit-tests-unrelated-to-deployment";
  });
  it("집계 요청은 해당 공개 주소와 유효 시간에만 허용", () => {
    const proof = viewPermit("forest", midnight)!;
    expect(validPermit("forest", proof, midnight)).toBe(true);
    expect(validPermit("other", proof, midnight)).toBe(false);
    expect(validPermit("forest", proof, midnight + 3660000)).toBe(false);
  });
});
