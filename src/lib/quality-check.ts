import type { SiteContent, SiteImage } from "./schema";
import {
  illustrationFor,
  kindFor,
  labelFor,
  onlyVisible,
  sectionsFor,
  sectionView,
  type SitePart,
} from "./page-model";
import { safeHttpUrl } from "./http-url";
import { projectBefore } from "./experience";

export type Suggestion = { part: SitePart; path: string; message: string; mobile?: boolean };

// Editorial guidance only. Missing required fields and invalid data continue
// to be validated separately on both the client and server.
export function qualityCheck(draft: SiteContent, today: string): Suggestion[] {
  const c = onlyVisible(draft);
  const visible = sectionsFor(c, false);
  const facts: Suggestion[] = [];
  const add = (part: SitePart, path: string, message: string, mobile = false) =>
    facts.push({ part, path, message, mobile });
  const images = new Map<string, { count: number; part: SitePart; path: string; first: string }>();
  const place = (part: SitePart, path: string, photo?: SiteImage | null) => {
    if (!photo) return;
    const old = images.get(photo.id);
    if (!old) images.set(photo.id, { count: 1, part, path, first: labelFor(c, part) });
    else images.set(photo.id, { count: old.count + 1, part, path, first: old.first });
  };
  place("hero", "hero", c.hero);
  if (!c.finish?.longTitle && (c.name.replace(/[^\x00-\x7f]/g, "xx").length > 22 || c.tagline.length > 44))
    add(
      "hero",
      c.tagline.length > 44 ? "tagline" : "name",
      "긴 제목과 소개가 휴대전화에서 잘 읽히는지 확인하세요.",
      true,
    );
  if (c.hero && c.hero.width < 720 && c.hero.height < 1000)
    add("hero", "hero", "대표 사진이 큰 화면에서 흐릿할 수 있어요. 더 큰 원본이 있다면 바꿔 보세요.");
  draft.actions?.forEach((a, i) => {
    if (a.target === "external") {
      if (a.url && (!/^https:\/\//i.test(a.url) || !safeHttpUrl(a.url)))
        add("hero", "actions." + i + ".url", "표지 버튼에 연결할 안전한 HTTPS 주소를 확인하세요.");
    } else if (!visible.includes(a.target)) {
      add(
        "hero",
        "actions." + i + ".label",
        "‘" + (a.label || "표지 버튼") + "’의 연결 영역이 비어 있거나 숨겨져 버튼이 보이지 않아요.",
      );
    }
  });
  if (
    !c.inquiryEnabled &&
    !c.phone &&
    !c.kakao &&
    !c.links.some((l) => l.url) &&
    !c.actions?.some((a) => a.target === "external" && a.url) &&
    !c.schedule?.some((e) => e.status === "open" && e.url)
  )
    add("contact", "inquiryEnabled", "연락할 방법이 없어요. 문의를 받으려면 양식이나 링크를 추가해 보세요.");
  for (const part of visible) {
    const kind = kindFor(c, part);
    const view = sectionView(c, part);
    if (kind === "about" || kind === "career" || kind === "schedule") {
      if (kind !== "about" || view.aboutLayout !== "text")
        place(
          part,
          "sectionPhotos." + kind,
          illustrationFor(view, view.sectionPhotos?.[kind], { about: 0, career: 1, schedule: 2 }[kind]),
        );
    }
    if (kind === "about" && view.about.trim().length > 420 && !view.about.trim().includes("\n"))
      add(part, "about", "긴 소개글에 문단을 나누면 휴대전화에서 읽기 좋아요.", true);
    if (kind === "projects") {
      view.projects.forEach((p, i) => {
        place(part, "projects." + i + ".image", p.image);
        if (p.beforeId && !projectBefore(view.projects, p))
          add(part, "projects." + i + ".beforeId", "‘" + p.title + "’의 변경 전 사진을 다시 골라 주세요.");
      });
      const unnamed = view.projects.findIndex((p) => /^(사진|작업)\s*\d+$/u.test(p.title.trim()));
      if (unnamed >= 0)
        add(
          part,
          "projects." + unnamed + ".title",
          "‘" + labelFor(c, part) + "’에 사진 번호로 된 제목이 있어요. 장면을 소개해 보세요.",
        );
    }
    if (kind === "services")
      view.services.forEach((s, i) =>
        place(part, "services." + i + ".image", illustrationFor(view, s.image, i)),
      );
    if (kind === "schedule") {
      const expired = view.schedule?.filter((e) => e.status === "open" && (e.until || e.date) < today) ?? [];
      if (expired.length)
        add(
          part,
          "schedule." + expired[0].id,
          "이미 지난 일정 " + expired.length + "개가 아직 모집 중이에요.",
        );
    }
  }
  const repeats = [...images.values()].filter((p) => p.count > 1);
  if (repeats.length) {
    const example = repeats[0];
    add(
      example.part,
      example.path,
      "여러 곳에 보이는 사진이 " +
        repeats.length +
        "장 있어요. ‘" +
        example.first +
        "’과 같은 사진을 확인하세요.",
    );
  }
  return facts;
}
