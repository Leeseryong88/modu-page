import { describe, it, expect, beforeAll } from "vitest";
import { contentSchema, imageIds, publishIssues, type SiteImage, EMPTY_CONTENT } from "@/lib/schema";
import { startContent, starters } from "@/lib/starter";
import { coverSizes, pressPhotoRatio } from "@/lib/media";
import { artSource, coverArtKeys } from "@/lib/cover-art";
import { identitySchema, type StartPreferences } from "@/lib/personalize";
import { parseStartBrief, recommendedDesign, incompleteOffer } from "@/lib/start-brief";
import { getExample } from "@/lib/examples";
import { recipes, matchRecipe, suggestedSpecialty } from "@/lib/site-recipes";
import { recommendedCover, planPhotos, startWithPhotos, START_PHOTO_LIMIT } from "@/lib/photo-plan";
import { remainingExamples } from "@/lib/sample-review";
import { applyStudioDesign, navigationFor, sectionOrder, onlyVisible } from "@/lib/site-structure";
import { insertSection, toggleSection, photoCount } from "@/lib/section-edit";
import { polishDesign } from "@/lib/design-assist";
import { qualityCheck } from "@/lib/quality-check";
import { colorForPixels } from "@/lib/photo-color";
import { suggestedGallery } from "@/lib/photo-layout";
import { projectBefore, experienceKeys, experiences } from "@/lib/experience";
import { INQUIRY_KINDS } from "@/lib/inquiry-kinds";
import { sectionsFor } from "@/lib/page-model";
import { readFileSync } from "node:fs";
import { imageSize } from "image-size";
import { addVisit, koreaDate, koreaDayStart, lastWeek } from "@/lib/visit-stats";
import { viewPermit, validPermit } from "@/lib/server/view-permit";

const image = (w = 1500, h = 800): SiteImage => ({ id: crypto.randomUUID(), width: w, height: h });
const example = getExample("trainer")!;
const sample = () => contentSchema.parse(startContent(example, undefined, true));
const identity = { name: "오늘의 정원", specialty: "꽃집", tagline: "계절을 담아요." };
const start = () => startContent(example, identity, true);
const options = { samples: [], replace: false, useServices: false };
describe("업종별 예시와 공개 전 품질", () => {
  it.each(experienceKeys)("%s 예시는 사진이 중복되지 않고 안내 버튼과 실제 섹션이 일치한다", (key) => {
    const source = starters.find((s) => s.example.slug === key)!.example;
    const c = contentSchema.parse(startContent(source, undefined, true));
    expect(INQUIRY_KINDS).toContain(experiences[key].kind);
    expect(c.navigation?.mode).toBe("scroll");
    expect(c.experience).toBe(key);
    expect(publishIssues(c)).toEqual([]);
    const photos = [
      c.hero,
      ...Object.values(c.sectionPhotos ?? {}),
      ...c.services.map((s) => s.image),
      ...c.projects.map((p) => p.image),
    ].filter(Boolean) as SiteImage[];
    expect(photos.length).toBe(13);
    expect(imageIds(c)).toHaveLength(13);
    expect(new Set(photos.map((img) => source.imageSources[img.id])).size).toBe(13);
    for (const img of photos) {
      const actual = imageSize(readFileSync("public" + source.imageSources[img.id]));
      expect([img.width, img.height], source.imageSources[img.id]).toEqual([actual.width, actual.height]);
    }
    expect([c.phone, c.kakao, c.region, c.hours, c.address]).toEqual(["", "", "", "", ""]);
    expect(c.links).toHaveLength(0);
    for (const action of c.actions ?? []) expect(sectionsFor(c, false)).toContain(action.target);
    expect(qualityCheck(c, "2026-12-26")).toEqual([]);
    const copy = applyStudioDesign(c, starters[1].design);
    expect(copy.projects).toEqual(c.projects);
    expect(copy.experience).toBe(key);
  });
  it("사진 비교는 같은 갤러리의 항목끼리만 복사하며 원문에 연결하지 않는다", () => {
    const source = starters.find((s) => s.example.slug === "interior")!.example.content;
    const { content } = insertSection(source, "projects", "projects", "projects");
    const items = content.blocks![0].data.projects!;
    expect(items[0].beforeId).not.toBe(source.projects[1].id);
    expect(projectBefore(items, items[0])).toBe(items[1]);
    expect(projectBefore(source.projects, items[0])).toBeUndefined();
    expect(projectBefore(items.slice(0, 1), items[0])).toBeUndefined();
    expect(contentSchema.safeParse(content).success).toBe(true);
    const plain = { ...source, experience: undefined };
    expect(remainingExamples(plain, { sample: "interior" }).some((x) => x.path === "projects.0.story")).toBe(
      true,
    );
  });
  it("기한과 버튼, 연락 방법, 중복된 사진과 긴 글을 확인하되 숨긴 내용은 제외한다", () => {
    const c = sample();
    c.tagline =
      "한글과 English를 섞어서 작성한 아주 긴 제목입니다. 작은 화면에서도 이렇게 길게 나오면 확인해 주세요.";
    c.actions = [{ target: "about", label: "소개" }];
    c.services[0].image = c.hero;
    c.navigation!.hidden = ["about", "contact"];
    const checks = qualityCheck(c, "2031-01-01");
    expect(checks.map((s) => s.path)).toEqual(
      expect.arrayContaining([
        "actions.0.label",
        "tagline",
        "inquiryEnabled",
        "services.0.image",
        "schedule." + c.schedule![0].id,
      ]),
    );
    c.navigation!.hidden.push("schedule", "services");
    expect(qualityCheck(c, "2031-01-01").some((s) => s.part === "schedule" || s.part === "services")).toBe(
      false,
    );
  });
  it("한 장, 두 장, 세로 사진과 많은 사진에 어울리는 기본 배치를 고른다", () => {
    expect(suggestedGallery([image()], "classic")).toBe("feature");
    expect(suggestedGallery([image(800, 1500)], "classic")).toBe("masonry");
    expect(suggestedGallery([image(), image()], "classic")).toBe("tiles");
    expect(
      suggestedGallery(
        Array.from({ length: 30 }, () => image()),
        "feature",
      ),
    ).toBe("tiles");
    const pics = [image(), image(), image(), image()];
    expect(startWithPhotos(start(), pics).gallery).toBe("tiles");
    expect(startWithPhotos(start(), pics).featureGallery).toBe(false);
    expect(startWithPhotos(start(), [image()]).projects).toHaveLength(0);
  });
  it("사진 배경색, 무채색과 투명도에 따라 기존 색상만 권한다", () => {
    const color = (r: number, g: number, b: number, a = 255) =>
      colorForPixels(new Uint8ClampedArray([r, g, b, a]));
    expect(color(32, 119, 64)).toBe("green");
    expect(color(40, 90, 181)).toBe("navy");
    expect(color(199, 162, 128)).toBe("brown");
    expect(color(201, 62, 30)).toBe("terracotta");
    expect(color(90, 88, 88)).toBe("charcoal");
    expect(color(40, 200, 30, 0)).toBe("charcoal");
  });
});
describe("업종과 내 사진으로 시작", () => {
  it("프레스의 새 맞춤 표지는 자동 배치 시 사진 비율을 따르고 기존 표지 위치는 유지한다", () => {
    const c = startContent(starters.find((s) => s.design.id === "press")!.example,
      { name: "카페", specialty: "카페", tagline: "" }, true);
    const hero = image(1500, 1000);
    const press = startWithPhotos(c, [hero]);
    expect(pressPhotoRatio(press)).toBe(1.5);
    expect(coverSizes(press)).toContain("46vw");
    expect(pressPhotoRatio({ ...press, coverArt: undefined })).toBeUndefined();
    expect(pressPhotoRatio({ ...press, hero: image(1600, 900) })).toBeCloseTo(16 / 9);
    expect(pressPhotoRatio({ ...press, hero: image(1000, 5000) })).toBe(0.78);
    expect(pressPhotoRatio({ ...press, heroPosition: "top" })).toBeUndefined();
  });
  it("등록된 단독 오타만 고쳐 쓰도록 제안하며 복합 상호는 바꾸지 않는다", () => {
    expect(suggestedSpecialty("헬쓰장")).toBe("헬스장");
    expect(suggestedSpecialty("필라테 쓰")).toBe("필라테스");
    expect(suggestedSpecialty("필라테스")).toBeUndefined();
    expect(suggestedSpecialty("우리동네 헬쓰장")).toBeUndefined();
    expect(suggestedSpecialty("카페헬쓰장")).toBeUndefined();
  });
  it("비슷한 이름의 두 행동 대신 준비 안내를 분리한다", () => {
    for (const specialty of ["헬스장", "영어학원", "수학학원", "전기 및 설비업체", "제조업체"]) {
      const c = startContent(starters[0].example, { name: "처음", specialty, tagline: "" }, true);
      expect(c.navigation?.names.contact).toContain("문의");
      expect(c.navigation?.names.about).toMatch(/준비|목표/);
    }
  });
  for (const recipe of recipes)
    it(recipe.title + "용 추천과 한 페이지 구성", () => {
      const selected = starters.find((row) => row.design.id === recipe.design);
      expect(selected).toBeDefined();
      const c = contentSchema.parse(
        startContent(selected!.example, { ...identity, specialty: recipe.title }, true),
      );
      expect(c.navigation?.mode).toBe("scroll");
      expect(c.industry).toBe(recipe.industry);
      expect(c.coverArt).toBe(recipe.art);
      expect(imageIds(c)).toEqual([]);
      expect([c.hero, c.logo]).toEqual([null, null]);
      expect(c.services).toEqual([]);
      expect(c.projects).toEqual([]);
      expect(c.career).toEqual([]);
      expect(c.links).toEqual([]);
      expect(c.about).not.toBe(c.tagline);
      expect(c.actions?.every((item) => sectionsFor(c, false).some((id) => id === item.target))).toBe(true);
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
  it("디자이너에게 의뢰하기 전에 읽을 내용과 실제 문의 경로를 구분한다", () => {
    const draft = startContent(example, { ...identity, specialty: "프리랜서 디자이너" }, true);
    expect(draft.navigation?.names).toMatchObject({ about: "의뢰 전 준비", contact: "작업 문의" });
    expect(draft.headings?.aboutTitle).toBe("의뢰 전 준비");
    expect(draft.actions).toContainEqual({ target: "contact", label: "작업 문의" });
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
  it("상호를 바꾸면 그대로 남은 예시 이름과 약칭 위치만 표시한다", () => {
    const cafe = startContent(getExample("cafe")!, undefined, true);
    const origin = { sample: "cafe" };
    expect(remainingExamples(cafe, origin).some((r) => r.exampleName)).toBe(false);
    cafe.name = "온유 커피";
    const rows = remainingExamples(cafe, origin).filter((r) => r.exampleName);
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: "headings.projectsTitle", exampleName: "모로" }),
      expect.objectContaining({ path: "headings.aboutTitle", exampleName: "모로" }),
      expect.objectContaining({ path: "about", exampleName: "모로커피" }),
      expect.objectContaining({ text: "거리에서 바라본 모로커피.", exampleName: "모로커피" }),
    ]));
    cafe.about = "여러모로 마음에 드는 공간입니다.";
    const changed = remainingExamples(toggleSection(cafe, "projects"), origin);
    expect(changed.filter((r) => r.exampleName).map((r) => r.path)).toEqual(["headings.aboutTitle"]);
    expect(cafe.about).toBe("여러모로 마음에 드는 공간입니다.");
  });
  it("영문 표지와 한글 소개를 연결하고 직접 입력한 이름은 보존한다", () => {
    const chef = startContent(getExample("chef")!, undefined, true);
    const origin = { sample: "chef" };
    chef.name = "윤서의 부엌";
    expect(remainingExamples(chef, origin).find((r) => r.path === "about")?.exampleName).toBe("서준");
    chef.name = "서준의 부엌";
    expect(remainingExamples(chef, origin).some((r) => r.exampleName)).toBe(false);
  });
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

describe("요청에서 직접 만든 내용만 반영", () => {
  const cafe = { name: "창가의 하루", specialty: "카페", tagline: "드립 커피와 과일 타르트" };
  const options: StartPreferences = {
    mood: "warm", priority: "services", address: "가상시 예시구", hours: "평일 낮",
    offers: [{ id: crypto.randomUUID(), title: "드립 커피", meta: "5,000원", description: "원두 선택" }],
  };
  it.each(["‘창가의 하루’라는 카페, 드립 커피와 과일 타르트", "창가의 하루 | 카페 | 드립 커피와 과일 타르트",
    "상호: 창가의 하루, 업종: 카페, 소개: 드립 커피와 과일 타르트"])("구분 가능한 입력을 보존한다 – %s", (input) => {
    expect(parseStartBrief(input)).toEqual(cafe);
  });
  it("모호한 문장, 범위를 넘긴 필드, 가격만 있는 항목은 추측하지 않는다", () => {
    expect(parseStartBrief("오늘 오후에는 카페에 가면 좋겠어")).toBeNull();
    expect(parseStartBrief("창가 | | 활동")).toBeNull();
    expect(parseStartBrief("가".repeat(31) + " | 카페")).toBeNull();
    expect(incompleteOffer({ ...cafe, preferences: { offers: [{ ...options.offers![0], title: "" }] } })).toBe(true);
    expect(identitySchema.safeParse({ ...cafe, preferences: { fees: ["가격"] } }).success).toBe(false);
    expect(identitySchema.safeParse({ ...cafe, preferences: { offers: Array(2).fill(options.offers![0]) } }).success).toBe(false);
  });
  it("같은 상호와 업종의 분위기를 바꿔도 업체 고유 정보와 직접 고른 디자인은 유지한다", () => {
    expect(recommendedDesign(cafe)).toBe("press");
    expect(recommendedDesign({ ...cafe, preferences: options })).toBe("bloom");
    const c = startContent(starters[3].example, { ...cafe, preferences: options }, true);
    expect(c.layout.top).toBe("motion");
    expect(c.color).toBe("green");
    expect(c.typography).toBe("serif");
    for (const photos of [[], [image()], [image(), image(), image()]]) {
      const actual = contentSchema.parse(startWithPhotos(c, photos, options));
      expect(actual.services).toEqual([{ ...options.offers![0], image: null }]);
      expect(actual.address).toBe(options.address);
      expect(actual.hours).toBe(options.hours);
      expect(actual.actions?.map(x => x.target)).toEqual(["services", "contact"]);
      expect(actual.navigation?.order[0]).toBe("services");
      expect(actual.tagline).toBe(cafe.tagline);
      expect(actual).not.toHaveProperty("preferences");
      expect(publishIssues(actual)).toEqual([]);
    }
  });
  it("콘텐츠가 없으면 빈 영역으로 가는 링크를 만들지 않는다", () => {
    for (const priority of ["services","projects","about","contact"] as const) {
      const value = { ...cafe, specialty: "", preferences: { priority } };
      const c = startContent(starters[1].example, value, true);
      expect(c.actions?.map((row) => row.target)).toEqual(["contact"]);
    }
  });
  it("모든 표지는 프로젝트 안에 있는 정적 SVG이고 예시 경력이나 가격을 꾸며내지 않는다", () => {
    for (const key of coverArtKeys) {
      const svg = readFileSync("public" + artSource(key), "utf8");
      expect(svg).toContain('viewBox="0 0 1200 900"');
      expect(svg).not.toMatch(/<script|<foreignObject|href=|<text|onload=/i);
    }
    for (const recipe of recipes) {
      expect([recipe.headline, recipe.guide, recipe.ask].join(" ")).not.toMatch(/\d{2}|수상 경력|고객 후기|자격증 보유|인증 완료/);
    }
    expect(matchRecipe("비영리법인")?.title).toBe("비영리단체");
    expect(matchRecipe("네일 아트")?.art).not.toBe(matchRecipe("동네 미용실")?.art);
  });
});

it.each(["미용·네일", "펜션", "풀빌라", "미용실", "네일아트"])("가격을 입력하지 않은 %s에 요금 정보를 예고하지 않는다", (specialty) => {
  const preferences: StartPreferences = {
    priority: "services",
    offers: [{ id: crypto.randomUUID(), title: "당일 문의", description: "예약 전 문의", meta: "2인 기준" }],
  };
  const c = startContent(starters[0].example, { ...identity, specialty, preferences }, true);
  expect(c.navigation?.names.services).not.toMatch(/가격|요금/);
  expect(c.actions?.[0].target).toBe("services");
  expect(c.actions?.[0].label).not.toMatch(/가격|요금/);
});
