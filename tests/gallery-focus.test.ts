import { describe, expect, it } from "vitest";
import { galleryFocus, galleryWindow } from "@/lib/gallery-focus";
import { contentSchema, type SiteContent } from "@/lib/schema";
import { insertSlide } from "@/lib/editor-slides";
import { insertSection, updateSection } from "@/lib/section-edit";
import { galleryExamples, resolveTemplate } from "@/lib/template-catalog";
import { sectionView } from "@/lib/page-model";
import { appendPhotos } from "@/lib/site-structure";

const chef = resolveTemplate({ kind: "example", slug: "chef" })!.content;
const florist = resolveTemplate({ kind: "example", slug: "florist" })!.content;
const pictures = Array.from({ length: 20 }, () => ({ id: crypto.randomUUID(), width: 600, height: 400 }));

describe("사진 갤러리의 코스 구성", () => {
  it("기존 요리사와 꽃집의 자동 구성, 해제한 갤러리, 사진 한 장과 일반 예시의 배치를 보존한다", () => {
    for (const { slug } of galleryExamples) {
      const source = resolveTemplate({ kind: "example", slug })!.content;
      const preferred = source.experience === "chef" ? 5 : source.experience === "florist" ? 3 : 0;
      const expected =
        source.projects.length >= 2 && source.featureGallery !== false
          ? Math.min(source.projects.length, preferred)
          : 0;
      expect(galleryFocus(source, "projects").count, slug).toBe(expected);
    }
    expect(galleryFocus(chef, "projects")).toMatchObject({ count: 5, style: "course" });
    expect(galleryFocus(florist, "projects")).toMatchObject({ count: 3, style: "petals" });
    expect(galleryFocus({ ...chef, featureGallery: false }, "projects").count).toBe(0);
    expect(galleryFocus(chef, "projects", 1).count).toBe(0);
  });

  it("추가한 갤러리에 원본의 설정을 물려주지 않고 빈 상태에서도 독립적으로 저장한다", () => {
    const original = { ...chef, featureGallery: true, featureGalleryCount: 2 };
    const { content, id } = insertSlide(original, "projects", "projects");
    const empty = sectionView(content, id);
    expect(empty.projects).toEqual([]);
    expect(empty.featureGalleryCount).toBeUndefined();
    expect(galleryFocus(empty, id).enabled).toBe(false);
    const changed = updateSection(content, id, (view) => ({
      ...view,
      featureGallery: true,
      featureGalleryStyle: "course",
      featureGalleryCount: 14,
    }));
    const saved = contentSchema.parse(changed);
    expect(galleryFocus(sectionView(saved, id), id)).toMatchObject({ enabled: true, count: 0 });
    const full = updateSection(saved, id, (view) => appendPhotos(view, pictures));
    const second = sectionView(contentSchema.parse(full), id);
    expect(galleryFocus(second, id).count).toBe(14);
    expect(galleryFocus(full, "projects").count).toBe(2);
    expect(full.projects).toEqual(content.projects);
    expect(second.projects.map((p) => p.image)).toEqual(pictures);
    const switched = updateSection(full, id, (view) => ({
      ...view,
      gallery: "journal",
      featureGallery: false,
    }));
    const off = sectionView(contentSchema.parse(switched), id);
    expect(off.gallery).toBe("journal");
    expect(galleryFocus(off, id)).toMatchObject({ count: 0, preferred: 14 });
    expect(off.projects).toEqual(second.projects);
  });

  it("복사 시 암묵적인 기본값과 사용자가 바꾼 수량을 유지하고 복사본에서만 다시 수정한다", () => {
    for (const original of [chef, florist, { ...chef, featureGalleryCount: 2 }]) {
      const { content, id } = insertSection(original, "projects", "projects", "projects");
      const view = sectionView(content, id);
      expect(galleryFocus(view, id)).toEqual(galleryFocus(original, "projects"));
      const again = insertSection(content, "projects", id, id);
      const edited = updateSection(again.content, again.id, (x) => ({ ...x, featureGalleryCount: 1 }));
      const copy = sectionView(contentSchema.parse(edited), again.id);
      expect(galleryFocus(copy, again.id).count).toBe(1);
      expect(copy.projects.map((p) => p.id)).not.toEqual(view.projects.map((p) => p.id));
      expect(copy.projects.map((p) => p.image)).toEqual(view.projects.map((p) => p.image));
      expect(sectionView(edited, id).projects).toEqual(view.projects);
      expect(galleryFocus(edited, "projects")).toEqual(galleryFocus(original, "projects"));
    }
  });

  it("사이트 전체와 추가 슬라이드에서 정수 1~60장만 허용하고 다른 섹션은 거절한다", () => {
    for (const size of [0, -1, 1.5, 1, 60, 61]) {
      const valid = size === 1 || size === 60;
      const set = (view: SiteContent) => ({ ...view, featureGalleryCount: size });
      expect(contentSchema.safeParse(set(chef)).success).toBe(valid);
      const { content, id } = insertSection(chef, "projects", "hero");
      expect(contentSchema.safeParse(updateSection(content, id, set)).success).toBe(valid);
    }
    const { content } = insertSection(chef, "about", "hero");
    content.blocks![0].data.featureGalleryCount = 3;
    expect(contentSchema.safeParse(content).success).toBe(false);
  });

  it("사진을 지우거나 추가할 때 현재 개수에 맞추고 12장보다 많은 코스도 빠짐없이 노출한다", () => {
    const view = { ...chef, featureGalleryCount: 32 };
    expect(galleryFocus(view, "projects", 0).count).toBe(0);
    expect(galleryFocus(view, "projects", 1).count).toBe(1);
    expect(galleryFocus(view, "projects", 14).count).toBe(14);
    expect(galleryFocus(view, "projects", 60).count).toBe(32);
    for (let count = 0; count <= 60; count++) {
      expect(galleryWindow(60, count)).toBeGreaterThanOrEqual(count);
      expect(galleryWindow(60, count, 60)).toBe(60);
    }
    expect(galleryWindow(60, 5)).toBe(12);
    expect(galleryWindow(60, 13)).toBe(25);
    expect(galleryWindow(60, 13, 12)).toBe(37);
  });
});
