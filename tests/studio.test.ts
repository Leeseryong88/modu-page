import { parseDraftFile } from "@/lib/draft-file";
import { canvasField, readCanvasText, writeCanvasText } from "@/lib/canvas-text";
import { contactCopy } from "@/lib/business-copy";
import { defaultCoverAction } from "@/lib/page-model";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/lib/examples";
import {
  contentSchema,
  recoveryContentSchema,
  EMPTY_CONTENT,
  imageIds,
  publishIssues,
  type SiteContent,
} from "@/lib/schema";
import {
  applyStudioDesign,
  hasContent,
  labelFor,
  navigationFor,
  onlyVisible,
  sectionOrder,
  sectionsFor,
  sectionView,
  studioDesigns,
} from "@/lib/site-structure";
import {
  unpublishedChanges,
  sameSiteContent,
  insertSection,
  moveSection,
  photoCount,
  removeSection,
  toggleSection,
  updateSection,
} from "@/lib/section-edit";
import { starters, startContent } from "@/lib/starter";
import { mediaUrl, responsiveSource, coverSizes, coverSource } from "@/lib/media";

const sample = () => startContent(EXAMPLES.find((e) => e.slug === "cafe")!, undefined, true);
const image = { id: crypto.randomUUID(), width: 1920, height: 1080 };

describe("페이지에서 문구 직접 수정", () => {
  it("복제한 영역의 제목, 설명, 가격이 원본 및 기존 사진에 영향을 주지 않는다", () => {
    const original = sample();
    const { id, content } = insertSection(original, "services", "services", "services");
    let draft = content;
    for (const [path, value] of [
      ["headings.servicesTitle", "여름 메뉴"],
      ["services.0.title", "여름 라테"],
      ["services.0.description", "시원한 오트 라테"],
      ["services.0.meta", "6,500원"],
    ]) {
      const key = canvasField(id, path)!;
      draft = writeCanvasText(draft, key, value);
      expect(readCanvasText(draft, key)).toBe(value);
    }
    expect(draft.services).toEqual(original.services);
    expect(draft.headings).toEqual(original.headings);
    expect(imageIds(draft)).toEqual(imageIds(content));
    expect(contentSchema.safeParse(draft).success).toBe(true);
  });
  it("공통 이름은 모든 표시 위치에서 변경되고 소개글은 선택한 복제본에만 남는다", () => {
    const { id, content } = insertSection(sample(), "about", "about", "about");
    const copy = writeCanvasText(content, canvasField(id, "about")!, "새 이야기");
    const updated = writeCanvasText(copy, canvasField(id, "name")!, "동백 카페");
    expect(updated.about).toBe(content.about);
    expect(updated.name).toBe("동백 카페");
    expect(sectionView(updated, id).about).toBe("새 이야기");
    expect(sectionView(updated, id).name).toBe("동백 카페");
    expect(readCanvasText(updated, canvasField("contact", "name")!)).toBe("동백 카페");
  });
  it("편집 허용 항목 외 속성, 최대 글자 수, 취소에 따른 기본 문구 복원", () => {
    for (const path of ["actions.0.url","links.0.url","projects.0.id","projects.0.image","services.0.price","headings.unknown","navigation.mode"])
      expect(canvasField("hero",path)).toBeUndefined();
    const site = sample();
    expect(writeCanvasText(site, canvasField("hero","name")!, "가".repeat(31))).toBe(site);
    const heading = canvasField("about","headings.aboutTitle")!;
    const initial = readCanvasText(site,heading);
    const revised = writeCanvasText(site,heading,"우리 매장");
    expect(readCanvasText(writeCanvasText(revised,heading,initial),heading)).toBe(initial);
  });
});

describe("완성된 예시와 신규 원페이지", () => {
  it.each(EXAMPLES.map((ex) => [ex.slug, ex] as const))(
    "%s에는 실제 연락처와 신청 경로가 없고 원페이지로 시작한다",
    (_slug, example) => {
      const c = contentSchema.parse(startContent(example));
      expect(c).toMatchObject({
        phone: "",
        kakao: "",
        address: "",
        region: "",
        hours: "",
        links: [],
        navigation: { mode: "scroll" },
      });
      expect(c.schedule?.some((e) => e.url || e.place)).toBeFalsy();
      expect(c.actions?.some((a) => a.target === "external")).toBeFalsy();
    },
  );
  it.each(starters)(
    "$design.name의 전체 예시만 예시 사진을 포함하고 내 정보로 시작하면 디자인만 이어받는다",
    ({ example, design }) => {
      const identity = { name: "홍연", specialty: "제작", tagline: "내 손으로 만듭니다" };
      for (const personal of [false, true]) {
        const c = contentSchema.parse(startContent(example, personal ? identity : undefined, true));
        expect(c.layout.top).toBe(design.id);
        if (personal) {
          expect(c).toMatchObject({ ...identity, textCover: true, hero: null, logo: null,
            about: "", projects: [], reviews: [], schedule: [], career: [] });
          expect(imageIds(c)).toEqual([]);
          expect(c.actions).toEqual([{ target: "contact", label: "문의하기" }]);
        } else {
          expect(c.hero).toBeTruthy();
          expect(c.about?.length).toBeGreaterThan(0);
          expect(c.projects.length).toBeGreaterThan(0);
        }
        expect(c.actions?.length).toBeGreaterThan(0);
        expect(publishIssues(c)).toEqual([]);
      }
    },
  );
  it.each(starters)("첫 화면에서 고른 $design.name과 복사되는 전체 디자인의 내용이 같다", ({ example }) => {
    expect(startContent(example, undefined, true)).toEqual(example.content);
    expect(example.content.highlights?.some((h) => ["서울", "성수", "제주"].includes(h.value))).toBeFalsy();
  });
  it("업종별 메뉴를 제공하며 사진과 작성자의 직업을 구분한다", () => {
    const c = sample();
    expect(labelFor(c, "services")).toBe("메뉴");
    expect(labelFor(c, "projects")).toBe("매장 사진");
    const ex = EXAMPLES.find((e) => e.slug === "cafe")!;
    const identity = { name: "담담 작업실", specialty: "도예가", tagline: "생활 도구" };
    const own = startContent(ex, identity, true);
    expect(own.industry).toBe("기타");
    expect(own.specialty).toBe("도예가");
    expect(own.headings?.aboutTitle).toBe("도예가");
    expect(labelFor(own, "services")).not.toBe("메뉴");
    const shop = startContent(EXAMPLES[0], { ...identity, specialty: "꽃집" }, true);
    expect(shop.industry).toBe("꽃집");
    expect(labelFor(shop, "projects")).toBe("꽃과 공간");
    expect(shop.coverArt).toBe("garden");
    expect(shop.projects).toEqual([]);
    expect(shop.actions?.[0]).toEqual({ target: "contact", label: "주문 문의" });
  });
  it("매장 예시의 메뉴와 사진 영역에는 같은 사진 목록을 연속으로 넣지 않는다", () => {
    const c = sample();
    expect(c.services.map((s) => s.image)).toEqual([null, null, null]);
    expect(c.projects.every((p) => p.image)).toBe(true);
  });
  it("새 사이트의 문의 안내는 설정한 수단을 따르고 모든 수단을 끄면 빈 영역을 생략한다", () => {
    const c = sample();
    expect(contactCopy(c).contactIntro).not.toContain("전화");
    const off = { ...c, inquiryEnabled: false };
    expect(hasContent(off, "contact")).toBe(false);
    expect(hasContent({ ...off, phone: "010-0000-0000" }, "contact")).toBe(true);
    expect(hasContent({ ...off, address: "방문 주소" }, "contact")).toBe(true);
    expect(contactCopy({ ...off, phone: "010-0000-0000" }).contactIntro).toContain("전화");
    expect(hasContent({ ...off, designVersion: undefined }, "contact")).toBe(true);
  });
  it("사용자가 사진 없는 표지를 명시적으로 선택할 수 있다", () => {
    const text = { ...sample(), hero: null, projects: [], services: [], actions: [] };
    expect(publishIssues(text).map((i) => i.path)).toContain("hero");
    expect(publishIssues({ ...text, textCover: true })).toEqual([]);
  });
});

describe("영역과 공개 문서", () => {
  it("예전 메뉴에 없는 항목을 복원하고 기본 순서와 탭 모드를 보존한다", () => {
    const c: SiteContent = {
      ...sample(),
      navigation: {
        mode: "tabs",
        names: { projects: "사진" },
        hidden: ["career"],
        order: ["projects", "about", "services", "schedule", "career"],
      },
    };
    expect(sectionOrder(c)).toEqual([
      "projects",
      "about",
      "services",
      "schedule",
      "career",
      "reviews",
      "faq",
      "contact",
    ]);
    expect(navigationFor(c).mode).toBe("tabs");
    expect(labelFor(c, "projects")).toBe("사진");
    const clone = structuredClone(c);
    for (const design of studioDesigns) {
      const next = contentSchema.parse(applyStudioDesign(c, design));
      expect({ ...next, layout: c.layout, color: c.color, gallery: c.gallery }).toEqual({
        ...c,
        navigation: navigationFor(c),
      });
    }
    expect(c).toEqual(clone);
  });
  it("기본 섹션을 숨겨도 초안의 글·사진은 보존하고 공개본의 제목과 사진 허용 목록에서 제거한다", () => {
    const c = sample();
    c.sectionPhotos = { about: image };
    c.headings = { ...c.headings, aboutTitle: "아직 비밀" };
    const hidden = toggleSection(c, "about");
    const projected = onlyVisible(hidden);
    expect(projected.about).toBe("");
    expect(JSON.stringify(projected)).not.toContain("아직 비밀");
    expect(imageIds(projected)).not.toContain(image.id);
    expect(onlyVisible(toggleSection(hidden, "about"))).toEqual(c);
  });
  it("메뉴에서만 뺀 섹션은 본문과 표지 버튼으로 계속 열 수 있다", () => {
    const c = sample();
    c.actions = [{label: "사진 보기", target: "projects"}];
    c.navigation = { ...navigationFor(c), menuHidden: ["projects"] };
    expect(sectionsFor(c, false)).toContain("projects");
    expect(onlyVisible(c).actions?.[0].target).toBe("projects");
  });
  it("복제한 소개는 자동으로 가져온 사진까지 유지하고 개별 변경만 받는다", () => {
    const c = { ...sample(), illustrate: true, sectionPhotos: {} },
      { id, content } = insertSection(c, "about", "about", "about");
    const next = updateSection(content, id, (view) => ({ ...view, about: "별도 소개", aboutLayout: "center" }));
    expect(next.about).toBe(c.about);
    expect(sectionView(next, id)).toMatchObject({
      about: "별도 소개",
      aboutLayout: "center",
      sectionPhotos: { about: c.projects[0].image },
    });
    expect(contentSchema.parse(next)).toEqual(next);
    expect(sectionOrder(next)[sectionOrder(next).indexOf("about") + 1]).toBe(id);
    expect(sectionOrder(moveSection(next, id, 0))[0]).toBe(id);
    expect(hasContent(next, id)).toBe(true);
    expect(sectionView(next, id).illustrate).toBe(false);
  });
  it("반복 복제 시 여러 메뉴가 같은 이름으로 보이지 않는다", () => {
    let c = sample();
    for (let i = 0; i < 13; i++) c = insertSection(c, "about", "about", "about").content;
    const names = c.blocks!.map(({ id }) => labelFor(c, id));
    expect(new Set(names).size).toBe(13);
    expect(contentSchema.safeParse(c).success).toBe(true);
  });
  it("서비스 또는 갤러리 복제 시 사진을 참조하고 항목 ID는 새로 발급한다", () => {
    const c = sample();
    c.illustrate = true;
    c.services = c.services.map((row) => ({ ...row, image: undefined }));
    for (const kind of ["projects", "services"] as const) {
      const { id, content } = insertSection(c, kind, kind, kind);
      expect(sectionView(content, id)[kind][0].id).not.toBe(c[kind][0].id);
      expect(sectionView(content, id)[kind][0].image).toEqual(c.projects[0].image);
      expect(imageIds(content).sort()).toEqual(imageIds(c).sort());
      expect(contentSchema.safeParse(content).success).toBe(true);
    }
  });
  it("숨김과 삭제 시 다른 비공개 영역을 덮어쓰거나 복제본의 이름, 제목, 이미지, 버튼을 노출하지 않는다", () => {
    const c = sample();
    const { id, content } = insertSection(toggleSection(c, "projects"), "about", "hero");
    const changed = updateSection(content, id, (view) => ({
      ...view,
      about: "숨겨진 문구",
      sectionPhotos: { about: image },
      headings: { aboutTitle: "숨겨진 제목" },
    }));
    changed.navigation!.names[id] = "숨겨진 메뉴";
    changed.navigation!.menuHidden = [id];
    changed.surfaces = { [id]: "ink" };
    changed.actions = [{ target: id, label: "숨겨진 동작" }];
    const visible = onlyVisible(toggleSection(changed, id));
    expect(JSON.stringify(visible)).not.toContain("숨겨진");
    expect(imageIds(visible)).not.toContain(image.id);
    expect(contentSchema.safeParse(visible).success).toBe(true);
    const removed = removeSection(changed, id);
    expect(contentSchema.parse(removed).projects).toEqual(c.projects);
    expect(JSON.stringify(removed)).not.toContain(id);
    expect(removed.navigation?.hidden).toEqual(["projects"]);
  });
  it("문의 숨김은 전화, SNS, 문의 양식, 문의 제목과 버튼을 공개하지 않는다", () => {
    const c = sample();
    const contact = {
      ...c,
      phone: "010-0000-0000",
      address: "준비 중",
      hours: "09:00",
      kakao: "https://pf.kakao.com/check",
      links: [{ id: crypto.randomUUID(), label: "개인", url: "https://example.test" }],
    };
    const result = onlyVisible(toggleSection(contact, "contact"));
    expect(result).toMatchObject({
      phone: "",
      address: "",
      hours: "",
      kakao: "",
      links: [],
      inquiryEnabled: false,
    });
    expect(result.headings?.contactTitle).toBeUndefined();
    expect(result.actions?.some((a) => a.target === "contact")).toBe(false);
  });
  it("중복·유실된 ID, 빈 내용 키, 잘못된 영역의 데이터와 과다 사진은 저장할 수 없다", () => {
    const c = sample(),
      { content, id } = insertSection(c, "faq", "hero");
    const block = content.blocks![0];
    for (const bad of [
      { ...content, blocks: [block, block] },
      { ...content, blocks: [] },
      { ...content, blocks: [{ ...block, data: {} }] },
      { ...content, blocks: [{ ...block, data: { faq: [], about: "다른 영역" } }] },
      { ...content, blocks: [{ ...block, data: { faq: [], headings: { contactTitle: "문의" } } }] },
      { ...content, navigation: { ...content.navigation, order: [...sectionOrder(content), id] } },
    ])
      expect(contentSchema.safeParse(bad).success).toBe(false);
    const full = {
      ...c,
      projects: Array.from({ length: 60 }, () => ({ ...c.projects[0], id: crypto.randomUUID() })),
    };
    expect(() => insertSection(full, "projects", "hero", "projects")).toThrow(/60장/);
    const extra = insertSection(full, "projects", "hero");
    const tooMany = updateSection(extra.content, extra.id, (v) => ({ ...v, projects: c.projects }));
    expect(photoCount(tooMany)).toBeGreaterThan(60);
    expect(contentSchema.safeParse(tooMany).success).toBe(false);
  });
  it("표시 중인 복제 섹션의 실제 초안 행 번호로 검증 오류를 전달한다", () => {
    const first = insertSection(sample(), "faq", "hero");
    const second = insertSection(toggleSection(first.content, first.id), "faq", "about");
    const c = updateSection(second.content, second.id, (v) => ({ ...v, faq: [{ question: "", answer: "답변" }] }));
    expect(publishIssues(c).map((i) => i.path)).toEqual(["blocks.1.data.faq.0.question"]);
    expect(publishIssues(toggleSection(c, second.id))).toEqual([]);
  });
  it("숨긴 목적지를 건너뛰어도 두번째 버튼의 오류 위치를 유지한다", () => {
    const c = toggleSection(sample(), "projects");
    c.actions = [
      { label: "", target: "projects" },
      { label: "문의", target: "external", url: "" },
    ];
    expect(publishIssues(c).map((i) => i.path)).toEqual(["actions.1.url"]);
  });
  it("연락처를 입력하다 끊겨도 복구가 가능하고 실제 저장 검증은 유지한다", () => {
    const half = {
      ...sample(),
      phone: "010-2",
      links: [{ id: crypto.randomUUID(), url: "http", label: "내 계정" }],
    };
    expect(contentSchema.safeParse(half).success).toBe(false);
    expect(recoveryContentSchema.parse(half)).toEqual(half);
    expect(recoveryContentSchema.safeParse({ ...half, hero: { id: "unknown" } }).success).toBe(false);
  });
  it("사진이 없는 기본 초안의 옛 필드를 그대로 읽는다", () => {
    expect(contentSchema.parse({ ...EMPTY_CONTENT })).toEqual(EMPTY_CONTENT);
  });
});

describe("반응형 원본과 썸네일", () => {
  it("세로 사진의 실제 폭으로 후보를 표시하고 원본보다 큰 사진은 만들지 않는다", () => {
    const portrait = { ...image, width: 1000, height: 2000 };
    const variants = responsiveSource("uid", portrait, "test-site");
    expect(variants).toContain("size=thumb&site=test-site 320w");
    expect(variants).toContain("size=compact&site=test-site 480w");
    expect(variants).toContain("size=display&site=test-site 800w");
    expect(variants).toContain(mediaUrl("uid", portrait, "test-site") + " 1000w");
    expect(responsiveSource("uid", { ...image, width: 400, height: 600 })).toBeUndefined();
  });
});

describe("표지와 첫 사진", () => {
  it("높은 표지에 가로 사진을 채울 때 작은 파일이 확대되는 것을 막는다", () => {
    const content = { ...applyStudioDesign(sample(), studioDesigns[0]), hero: image };
    const cover = coverSource("uid", content, "test-site");
    expect(cover).not.toContain("size=thumb");
    expect(cover).toContain("size=compact&site=test-site 960w");
    expect(responsiveSource("uid", image)).toContain("size=thumb");
    expect(coverSource("uid", { ...content, hero: { ...image, width: 840, height: 472 } })).toBeUndefined();
    expect(coverSource("uid", { ...content, hero: null })).toBeUndefined();
  });
  it("세로 사진, 전체 보기, 낮은 표지에는 작은 크기도 제공한다", () => {
    const c = applyStudioDesign(sample(), studioDesigns[0]);
    const contain = { ...image, crop: { x: 50, y: 50, zoom: 1, fit: "contain" as const } };
    expect(coverSource("uid", { ...c, hero: { ...image, width: 1080, height: 1920 } })).toContain("size=thumb");
    expect(coverSource("uid", { ...c, hero: contain })).toContain("size=thumb");
    expect(coverSource("uid", { ...sample(), hero: image })).toContain("size=thumb");
  });
  it("기본 버튼의 이름과 연결을 그대로 편집한다", () => {
    const c = sample();
    const nav = navigationFor(c);
    const named = { ...c, navigation: { ...nav, names: { projects: "식탁" } } };
    expect(defaultCoverAction(named)).toEqual({ target: "projects", label: "식탁 보기" });
    expect(defaultCoverAction({ ...named, navigation: { ...nav, hidden: ["projects"] } })?.target).not.toBe(
      "projects",
    );
  });
  it("컴포지션에 맞춰 미리 불러올 사진을 선택한다", () => {
    for (const design of studioDesigns) {
      const sizes = coverSizes(applyStudioDesign(sample(), design));
      if (design.id === "archive") expect(sizes).toContain("65vw");
      else if (design.id === "studio" || design.id === "bloom") expect(sizes).toContain("46vw");
      else expect(sizes).toBe("100vw");
    }
  });
});

it("예시 복구는 저장 키 순서와 무관하게 삭제 대기인 내용과 사진 순서까지 대조한다", () => {
  const draft = toggleSection(sample(), "about");
  const reordered = Object.fromEntries(Object.entries(draft).reverse()) as SiteContent;
  expect(sameSiteContent(draft, reordered)).toBe(true);
  expect(sameSiteContent({ ...draft, about: "숨겨 둔 내 글" }, reordered)).toBe(false);
  expect(sameSiteContent({ ...draft, projects: [...draft.projects].reverse() }, reordered)).toBe(false);
});

it("공개 상태 안내는 저장 키 순서와 숨긴 내용은 무시하고 실제 정렬 변경은 감지한다", () => {
  const draft = toggleSection(sample(), "about");
  const published = onlyVisible(draft);
  const reordered = Object.fromEntries(Object.entries(published).reverse()) as SiteContent;
  expect(unpublishedChanges({ ...draft, about: "비공개 편집 중" }, reordered)).toBe(false);
  expect(unpublishedChanges({ ...draft, projects: [...draft.projects].reverse() }, published)).toBe(true);
});

describe("내려받은 초안 파일", () => {
  const serialize = (content: SiteContent) => JSON.stringify({ content, slug: "yesterday" });
  const modern = { ...sample(), hero: image };
  const tabs = { ...modern, navigation: { ...navigationFor(modern), mode: "tabs" as const } };
  it("사진과 글을 복원해도 주소·계정·저장 번호를 가져오지 않는다", () => {
    const valid = contentSchema.parse(modern);
    expect(parseDraftFile(serialize(valid), EMPTY_CONTENT)).toEqual(valid);
    expect(parseDraftFile(JSON.stringify({ ...JSON.parse(serialize(valid)), revision: 81 }), modern)).toBeNull();
    expect(
      parseDraftFile(JSON.stringify({ ...JSON.parse(serialize(valid)), ownerId: "someone" }), modern),
    ).toBeNull();
  });
  it("초안 교체로 기존 탭이나 새 원페이지 표시 방식을 변경하지 않는다", () => {
    expect(parseDraftFile(serialize(modern), tabs)?.navigation?.mode).toBe("tabs");
    expect(parseDraftFile(serialize(tabs), modern)?.navigation?.mode).toBe("scroll");
  });
  it("작성 중인 번호는 보존하고 형식이 맞지 않는 파일과 외부 링크는 거절한다", () => {
    expect(parseDraftFile(serialize({ ...modern, phone: "010-4" }), modern)?.phone).toBe("010-4");
    expect(parseDraftFile("{}", modern)).toBeNull();
    expect(parseDraftFile("not json", modern)).toBeNull();
    expect(
      parseDraftFile(
        serialize({ ...modern, links: [{ id: crypto.randomUUID(), label: "홈", url: "invalid" }] }),
        modern,
      ),
    ).toBeNull();
  });
});
