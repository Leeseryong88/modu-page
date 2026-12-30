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
  slideTypes,
  toggleMenuLabel,
} from "@/lib/editor-slides";
import { finishSections, markForRemoval, restoreSection, updateSection } from "@/lib/section-edit";
import {
  editorSections,
  hasContent,
  labelFor,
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
