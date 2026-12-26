import { illustrationFor, kindFor, sectionsFor, sectionView, labelFor } from "./page-model";
import { updateSection } from "./section-edit";
import { suggestedGallery } from "./photo-layout";
import type { SiteContent } from "./schema";

// A design change is one reversible draft edit. Never pick images from a
// private library, change text or links, or touch a section hidden by its owner.
export function polishDesign(c: SiteContent) {
  const notes: string[] = [];
  const order = sectionsFor(c, false);
  const density = order.reduce((n, key) => {
    const kind = kindFor(c, key),
      v = sectionView(c, key);
    if (
      kind === "projects" ||
      kind === "services" ||
      kind === "reviews" ||
      kind === "faq" ||
      kind === "career" ||
      kind === "schedule"
    )
      return n + (v[kind]?.length ?? 0);
    return n;
  }, 0);
  const finish: NonNullable<SiteContent["finish"]> = {
    spacing:
      order.length >= 7 || density >= 18
        ? "compact"
        : order.length <= 2 && density <= 4
          ? "roomy"
          : "regular",
    longTitle: c.name.replace(/[^\x00-\x7f]/g, "xx").length > 14 || c.tagline.length > 44,
    shade: !!c.hero && ["cinema", "ocean", "noir"].includes(c.layout.top),
  };
  if (finish.spacing !== c.finish?.spacing)
    notes.push(
      {
        regular: "문단 폭과 영역 사이 간격을 일정하게 조정",
        compact: "내용이 긴 페이지의 영역 사이 여백 줄이기",
        roomy: "짧은 페이지에 넉넉한 여백 더하기",
      }[finish.spacing],
    );
  if (finish.longTitle !== !!c.finish?.longTitle)
    notes.push(finish.longTitle ? "긴 표지 문구 크기와 줄 간격 조절" : "표지 글자 크기 복원");
  if (finish.shade !== !!c.finish?.shade)
    notes.push(finish.shade ? "사진 위 글자를 읽기 쉽게 배경 밝기 낮추기" : "표지 사진 밝기 복원");
  let next = { ...c, finish } as SiteContent;
  let repeated = 0;
  // Only unassigned slots can borrow a gallery photo. Disable the repeated
  // illustration locally, without removing a single user-placed picture.
  if (c.illustrate && order.includes("projects")) {
    for (const [index, key] of (["about", "career", "schedule"] as const).entries()) {
      if (
        !order.includes(key) ||
        c.sectionPhotos?.[key] !== undefined ||
        !illustrationFor(c, undefined, index)
      )
        continue;
      if (key === "about" && c.aboutLayout === "text") continue;
      next.sectionPhotos = { ...next.sectionPhotos, [key]: null };
      repeated++;
    }
    if (order.includes("services")) {
      next.services = c.services.map((row, i) => {
        if (row.image !== undefined || !illustrationFor(c, undefined, i)) return row;
        repeated++;
        return { ...row, image: null };
      });
    }
  }
  if (repeated) notes.push("중복된 자동 삽화 " + repeated + "장 정리 · 갤러리 원본 유지");
  for (const part of order) {
    const view = sectionView(next, part);
    const kind = kindFor(next, part);
    const label = labelFor(next, part);
    if (kind === "projects") {
      const photos = view.projects.flatMap((p) => (p.image ? [p.image] : []));
      const gallery = suggestedGallery(photos, view.gallery);
      if (gallery && gallery !== view.gallery) {
        const summary =
          gallery === "masonry"
            ? "원래 비율로 배열"
            : gallery === "feature"
              ? "한 장을 크게 보여 주는 배치"
              : gallery === "tiles"
                ? "격자로 한눈에 보기"
                : "큰 사진과 작은 사진을 교차 배치";
        notes.push(label + " · " + summary);
        next = updateSection(next, part, (v) => ({ ...v, gallery }));
      }
    }
    if (
      kind === "services" &&
      view.services.length >= 3 &&
      view.services.every((row) => !row.image) &&
      view.serviceLayout !== "rows"
    ) {
      notes.push(label + " · 사진이 없는 항목을 목록으로 정렬");
      next = updateSection(next, part, (v) => ({ ...v, serviceLayout: "rows" }));
    }
    if (kind === "about" && !view.aboutLayout && !illustrationFor(view, view.sectionPhotos?.about, 0)) {
      notes.push(label + " · 글 길이에 맞게 본문 정렬");
      next = updateSection(next, part, (v) => ({
        ...v,
        aboutLayout: v.about.length > 160 ? "text" : "center",
      }));
    }
  }
  return { content: next, notes };
}
