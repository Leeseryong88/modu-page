import { describe, it, expect } from "vitest";
import { editorSteps, newGuide, retainEmptySections } from "@/lib/editor-guide";
import {
  freePosition,
  insertSlide,
  moveSlide,
  nextItem,
  onePage,
  renameSlide,
  slideTools,
  slideTypeName,
  slideTypes,
  toggleMenuLabel,
} from "@/lib/editor-slides";
import {
  finishGuide,
  finishSections,
  historyWithoutSection,
  markForRemoval,
  restoreSection,
  toggleSection,
  updateSection,
} from "@/lib/section-edit";
import {
  editorSections,
  hasContent,
  labelFor,
  menuDisplay,
  menuSections,
  navigationFor,
  repeatable,
  sectionOrder,
  sectionView,
  type SitePart,
} from "@/lib/page-model";
import { contentSchema, type SiteContent } from "@/lib/schema";
import { galleryExamples, resolveTemplate } from "@/lib/template-catalog";
import { recipes } from "@/lib/site-recipes";
import { applyCoverLayout, applyStudioDesign, studioDesigns } from "@/lib/site-structure";

const cafe = resolveTemplate({ kind: "example", slug: "cafe" })!.content;
const nav = navigationFor(cafe);
const workingOrder = (c: SiteContent) => editorSections(c).filter((k) => !c.navigation?.hidden.includes(k));

describe("자유편집 슬라이드", () => {
  it("상단 메뉴가 9개 이상이거나 이름이 총 37자 이상이면 넓은 화면에서도 접는다", () => {
    const eight = Array.from({ length: 8 }, () => ({ label: "수업일정" }));
    expect(menuDisplay(eight)).toEqual({ characters: 32, compact: false });
    expect(menuDisplay([...eight, { label: "소개" }])).toEqual({ characters: 34, compact: true });
    eight[0].label = "개인 수업 일정";
    expect(menuDisplay(eight)).toEqual({ characters: 36, compact: false });
    eight[0].label += "표";
    expect(menuDisplay(eight)).toEqual({ characters: 37, compact: true });
  });

  it("대표 화면에서 핵심 정보를 최대 네 개까지 기존 정보 뒤에 추가한다", () => {
    let view: SiteContent = { ...cafe, highlights: undefined };
    const first = nextItem(view, "hero")!;
    for (let i = 0; i < 4; i++) {
      const next = nextItem(view, "hero")!;
      expect(next.field).toBe("highlights." + i + ".value");
      const changed = updateSection(view, "hero", next.append!);
      expect(changed.highlights).toEqual([...(view.highlights ?? []), { value: "", label: "" }]);
      expect(changed.projects).toEqual(cafe.projects);
      expect(contentSchema.safeParse(changed).success).toBe(true);
      view = {
        ...changed,
        highlights: changed.highlights!.map((row, k) =>
          i === k ? { value: i + "시간", label: "운영" } : row,
        ),
      };
    }
    expect(nextItem(view, "hero")).toBeUndefined();
    expect(first.append!(view)).toBe(view);
  });
  it("예시와 업종별 메뉴 및 기존 페이지 순서를 그대로 읽는다", () => {
    const templates = [
      ...galleryExamples.map(({ slug }) => resolveTemplate({ kind: "example", slug })!.content),
      ...recipes.map(({ title }) => resolveTemplate({ kind: "industry", title, specialty: "" })!.content),
    ];
    for (const original of templates) {
      const before = structuredClone(original);
      const page = onePage(original);
      expect(navigationFor(page).mode).toBe("scroll");
      expect(sectionOrder(page)).toEqual(sectionOrder(original));
      expect(menuSections(page)).toEqual(menuSections(original));
      expect(onePage(page)).toBe(page);
      expect(original).toEqual(before);
    }
  });

  it("이전 메뉴별 페이지의 보이는 항목과 자식 순서를 유지하며 한 페이지로 바꾼다", () => {
    const old: SiteContent = {
      ...cafe,
      navigation: {
        ...nav,
        mode: "tabs",
        groups: { about: "services" },
        pageHidden: ["projects"],
        menuHidden: ["contact"],
      },
    };
    const page = onePage(old);
    expect(menuSections(page)).toEqual(menuSections(old));
    expect(workingOrder(page)).toEqual(workingOrder(old));
    expect(page.navigation?.mode).toBe("scroll");
    expect(page.navigation?.menuHidden).toEqual(expect.arrayContaining(["projects", "about"]));
    expect(old.navigation?.mode).toBe("tabs");
    expect(contentSchema.safeParse(page).success).toBe(true);
    expect(freePosition(page, { ...newGuide(), mode: "guided", current: "overview" }).current).toBe("hero");
    const progress = { ...newGuide(), mode: "guided" as const, current: "projects" as const, kept: ["ok"] };
    expect(freePosition(page, progress)).toEqual({ ...progress, mode: "free" });
    expect(freePosition(markForRemoval(page, "projects"), progress).current).toBe("hero");
  });

  it("표지 배치만 바꾸면 나머지 디자인은 유지되고 원래 표지를 고르면 원본과 일치한다", () => {
    for (const design of studioDesigns) {
      const site = applyStudioDesign(cafe, design);
      const original = structuredClone(site);
      let draft = site;
      for (const { id } of studioDesigns) {
        draft = applyCoverLayout(draft, id);
        expect(draft.layout.top).toBe(id);
        expect(draft.layout.theme ?? draft.layout.top).toBe(design.id);
        expect({ ...draft, layout: { ...site.layout } }).toEqual(original);
        expect(draft.layout.middle).toBe(site.layout.middle);
        expect(draft.layout.bottom).toBe(site.layout.bottom);
        expect(contentSchema.parse(draft).layout).toEqual(draft.layout);
        expect(applyCoverLayout(draft, design.id)).toEqual(original);
        expect(applyStudioDesign(draft, design)).toEqual(original);
      }
      expect(site).toEqual(original);
    }
  });

  it("이전 표지도 원래 본문 디자인을 보존하며 등록되지 않은 디자인은 거부한다", () => {
    const old = { ...cafe, layout: { ...cafe.layout, top: "split" as const } };
    const draft = applyCoverLayout(old, "bloom");
    expect(contentSchema.parse(draft).layout.theme).toBe("split");
    expect(applyCoverLayout(draft, "split")).toEqual(old);
    const invalid = { ...draft, layout: { ...draft.layout, theme: "not-a-theme" } };
    expect(contentSchema.safeParse(invalid).success).toBe(false);
  });

  it("메뉴를 복제하거나 이름을 바꿔도 배지는 원래 슬라이드 형식을 표시한다", () => {
    const { content, id } = insertSlide(cafe, "about", "hero", "about");
    const renamed = renameSlide(content, id, "수업 안내");
    expect(slideTypeName(renamed, id)).toBe("사진과 글");
    expect(slideTypeName(renamed, id)).toBe(slideTypeName(renamed, "about"));
    expect(slideTypeName(renamed, "services")).toBe("서비스 · 요금");
    expect(slideTypeName(renamed, "schedule")).toBe("일정(달력)");
    expect(slideTypeName(renamed, "menu")).toBe("상단 메뉴");
    expect(slideTypeName(renamed, "hero")).toBe("대표 화면");
  });

  it("홈페이지 이름, 표지 제목, 메뉴 이름은 각각 독립적이다", () => {
    const renamed = renameSlide(cafe, "hero", "마실 정원");
    expect(renamed).toEqual({ ...cafe, heroTitle: "마실 정원" });
    const next = renameSlide(renamed, "menu", "우연한 커피");
    expect(next).toEqual({ ...renamed, name: "우연한 커피" });
    const menu = renameSlide(next, "projects", "매장 사진");
    expect(menu).toEqual({ ...next, navigation: { ...nav, names: { ...nav.names, projects: "매장 사진" } } });
    expect(labelFor(menu, "projects")).toBe("매장 사진");
    const excluded = toggleMenuLabel(menu, "projects");
    expect(menuSections(excluded)).not.toContain("projects");
    expect(workingOrder(excluded)).toContain("projects");
    expect(menuSections(toggleMenuLabel(excluded, "projects"))).toEqual(menuSections(menu));
    expect(renameSlide(menu, "hero", "").heroTitle).toBeUndefined();
  });

  it("추가 슬라이드와 연락처를 포함해 어느 위치로 옮겨도 나머지 순서와 내용은 보존된다", () => {
    const base = insertSlide(cafe, "faq", "hero").content;
    const { content, id } = insertSlide(base, "services", "contact", "services");
    const order = workingOrder(content);
    expect(order.at(-1)).toBe(id);
    for (const from of order)
      for (const to of order) {
        const next = moveSlide(content, from, to);
        const expected = order.slice();
        expected.splice(order.indexOf(from), 1);
        expected.splice(order.indexOf(to), 0, from);
        expect(workingOrder(next)).toEqual(expected);
        expect({ ...next, navigation: content.navigation }).toEqual(content);
        expect(contentSchema.safeParse(next).success).toBe(true);
      }
    const pending = markForRemoval(content, id);
    expect(moveSlide(pending, id, "projects")).toBe(pending);
    expect(moveSlide(pending, "about", id)).toBe(pending);
    expect(editorSections(pending)).toContain(id);
    expect(workingOrder(restoreSection(pending, id))).toEqual(order);
    expect(editorSections(finishSections(pending))).not.toContain(id);
  });

  it("표지부터 마지막 연락처까지 모든 사이에 각 형식을 넣고 바로 편집할 수 있다", () => {
    const order = workingOrder(cafe);
    const anchors: SitePart[] = ["hero", ...order];
    for (const [index, after] of anchors.entries())
      for (const kind of slideTypes(cafe)) {
        const { content, id } = insertSlide(cafe, kind, after);
        const next = order.slice();
        next.splice(index, 0, id);
        expect(workingOrder(content)).toEqual(next);
        expect(editorSteps(content)).toContain(id);
        expect(contentSchema.safeParse(content).success).toBe(true);
        expect(slideTools(content, id).kind).toBe(kind);
        if (kind === "schedule") expect(slideTypes(content)).not.toContain(kind);
        const action = nextItem(content, id);
        if (action?.append) {
          const withRow = updateSection(content, id, action.append);
          expect(sectionView(withRow, id)[kind as "services" | "career" | "reviews" | "faq"]).toHaveLength(1);
          expect(withRow.services).toEqual(cafe.services);
          expect(contentSchema.safeParse(withRow).success).toBe(true);
        }
      }
    const final = finishSections(markForRemoval(cafe, "contact"));
    expect(slideTypes(final)).toContain("contact");
    const again = insertSlide(final, "contact", "hero").content;
    expect(workingOrder(again)[0]).toBe("contact");
    expect(contentSchema.safeParse(again).success).toBe(true);
    expect(() => insertSlide(again, "contact", "hero")).toThrow();
  });

  it("날짜가 비어 있어도 달력은 하나로 제한하고 삭제 확정 후 다시 넣을 수 있다", () => {
    const calendar = insertSlide(cafe, "schedule", "hero").content;
    expect(calendar.scheduleView).toBe("calendar");
    expect(hasContent(calendar, "schedule")).toBe(true);
    expect(workingOrder(calendar)[0]).toBe("schedule");
    expect(menuSections(calendar)).toContain("schedule");
    expect(slideTools(calendar, "schedule").duplicate).toBe(false);
    const removed = markForRemoval(calendar, "schedule");
    const restored = restoreSection(removed, "schedule");
    const existing = resolveTemplate({ kind: "example", slug: "diver" })!.content;
    expect(existing.scheduleView).toBeUndefined();
    for (const draft of [calendar, removed, restored, existing, markForRemoval(existing, "schedule")]) {
      expect(slideTypes(draft)).not.toContain("schedule");
      expect(() => insertSlide(draft, "schedule", "hero")).toThrow("하나만");
      expect(sectionOrder(draft).filter((id) => id === "schedule")).toHaveLength(1);
      expect(contentSchema.safeParse(draft).success).toBe(true);
    }
    const final = finishSections(removed);
    expect(final.scheduleView).toBeUndefined();
    expect(slideTypes(final)).toContain("schedule");
    const next = insertSlide(final, "schedule", "about").content;
    expect(workingOrder(next).indexOf("schedule")).toBe(workingOrder(next).indexOf("about") + 1);
    expect(contentSchema.safeParse(next).success).toBe(true);
    expect(
      contentSchema.safeParse({
        ...next,
        navigation: { ...next.navigation, order: [...sectionOrder(next), "schedule"] },
      }).success,
    ).toBe(false);
  });

  it("톱니바퀴에서 고른 슬라이드와 그 버튼만 지우고 다른 삭제 예정, 숨김, 확인 상태는 보존한다", () => {
    const initial = toggleSection(cafe, "about");
    const first = markForRemoval(initial, "services");
    const staged = markForRemoval(first, "projects");
    const before = structuredClone(staged);
    const done = finishSections(staged, "services");
    expect(staged).toEqual(before);
    expect(editorSections(done)).not.toContain("services");
    expect(done.services).toEqual([]);
    expect(done.navigation?.pendingRemoval).toEqual(["projects"]);
    expect(done.navigation?.hidden).toContain("about");
    expect(done.about).toBe(cafe.about);
    expect(restoreSection(done, "projects").projects).toEqual(cafe.projects);
    expect(done.actions).toEqual(cafe.actions!.slice(1));
    const kept = [
      "hero|actions.0.label|a",
      "hero|actions.1.label|b",
      "services|servicesTitle|c",
      "projects|projectsTitle|d",
    ];
    expect(finishGuide(staged, { ...newGuide(), kept }, "services").kept).toEqual([
      "hero|actions.0.label|b",
      "projects|projectsTitle|d",
    ]);
    expect(finishSections(staged, "contact")).toBe(staged);
    expect(contentSchema.safeParse(done).success).toBe(true);
  });

  it("완전 삭제한 복제본을 실행 취소로 되살리지 않고 이전 초안과 다른 수정은 유지한다", () => {
    const { id, content } = insertSlide(cafe, "about", "hero", "about");
    const renamed = renameSlide(content, id, "수업 안내");
    const edited = renameSlide(renamed, "hero", "새로운 제목");
    const staged = markForRemoval(edited, id);
    const history = [cafe, content, renamed, edited];
    const before = structuredClone(history);
    const retained = historyWithoutSection(history, staged, id);
    expect(history).toEqual(before);
    expect(retained[0]).toEqual(cafe);
    expect(retained.at(-1)?.heroTitle).toEqual(cafe.heroTitle);
    for (const entry of retained) {
      expect(JSON.stringify(entry)).not.toContain(id);
      expect(entry.about).toBe(cafe.about);
      expect(contentSchema.safeParse(entry).success).toBe(true);
    }
  });

  it("글을 지웠다 다시 입력해도 빈 슬라이드나 사진에 변화가 없다", () => {
    const empty = retainEmptySections(cafe, { ...cafe, about: "" });
    expect(workingOrder(empty)).toContain("about");
    const restored = retainEmptySections(empty, { ...empty, about: cafe.about });
    expect(restored).toEqual(cafe);
    const { content, id } = insertSlide(cafe, "about", "hero");
    expect(hasContent(content, id)).toBe(false);
    const withPhoto = updateSection(content, id, (v) => ({ ...v, sectionPhotos: { about: cafe.hero } }));
    expect(hasContent(withPhoto, id)).toBe(true);
    expect(withPhoto.sectionPhotos).toEqual(cafe.sectionPhotos);
  });

  it("슬라이드 종류에 맞는 배치와 사진 기능만 노출한다", () => {
    for (const id of ["hero", ...repeatable, "schedule", "contact"] as const) {
      const tools = slideTools(cafe, id);
      expect(tools.images).toBe(["hero", "about", "career", "services", "schedule", "projects"].includes(id));
      expect(tools.layout).toBe(["hero", "about", "services", "projects"].includes(id));
      if (id === "reviews") {
        expect(
          slideTools({ ...cafe, reviews: [{ author: "손님", role: "", quote: "반가웠어요." }] }, "reviews")
            .layout,
        ).toBe(true);
      }
      expect(tools.gallery).toBe(id === "projects");
    }
  });
});
