import { MAX_OBJECTS } from "./canvas-objects";
import { editorSteps, guideFor, newGuide, type GuideState } from "./editor-guide";
import {
  editorSections,
  hasContent,
  kindFor,
  MAX_BLOCKS,
  MAX_EVENTS,
  MAX_PHOTOS,
  sectionView,
  navigationFor,
  pageFor,
  repeatable,
  sectionOrder,
  type SectionId,
  type SitePart,
  type PageSection,
} from "./page-model";
import { insertSection, photoCount, moveSection } from "./section-edit";
import type { SiteContent } from "./schema";

export type Slide = SitePart | "menu" | "review";
export type SlideLabel = Exclude<Slide, "review">;

// Flatten only the editor's working copy. A legacy live site keeps its route
// handling and data until the owner explicitly publishes a new revision.
export function onePage(c: SiteContent): SiteContent {
  if (c.navigation?.mode !== "tabs") return c;
  const nav = navigationFor(c);
  const order = sectionOrder(c);
  const visible = editorSections(c).filter((id) => !nav.hidden.includes(id));
  // Only pageHidden is active in a tabbed site. Carrying stale scroll-mode
  // preferences over would hide links the owner can still see today.
  const hidden = new Set(nav.pageHidden);
  for (const id of visible) if (pageFor(c, id, visible) !== id) hidden.add(id);
  return { ...c, navigation: { ...nav, mode: "scroll", order, menuHidden: [...hidden] } };
}

export function renameSlide(c: SiteContent, id: SlideLabel, value: string): SiteContent {
  if (id === "menu") return { ...c, name: value.slice(0, 30) };
  if (id === "hero") {
    const next = { ...c, heroTitle: value.slice(0, 60) };
    if (!value) delete (next as SiteContent).heroTitle;
    return next;
  }
  const nav = navigationFor(c);
  return { ...c, navigation: { ...nav, names: { ...nav.names, [id]: value.slice(0, 12) } } };
}

export function toggleMenuLabel(c: SiteContent, id: SectionId): SiteContent {
  const nav = navigationFor(c);
  const items = new Set(nav.menuHidden);
  if (items.has(id)) items.delete(id);
  else items.add(id);
  return { ...c, navigation: { ...nav, menuHidden: [...items] } };
}

export function moveSlide(c: SiteContent, id: SectionId, target: SectionId) {
  const visible = editorSections(c).filter((key) => !c.navigation?.hidden.includes(key));
  if (id === target || !visible.includes(id) || !visible.includes(target)) return c;
  const page = onePage(c);
  return moveSection(page, id, sectionOrder(page).indexOf(target));
}

// Read positions written by both previous editors. Keep the owner's review
// decisions and recoverable slide IDs without storing a second document.
export function freePosition(content: SiteContent, state: GuideState = newGuide()) {
  const clean = guideFor(content, state);
  const current: Slide =
    state.current !== "overview" && editorSteps(content).includes(state.current) ? state.current : "hero";
  return { ...clean, mode: "free" as const, current };
}

export function slideTools(content: SiteContent, part: SitePart) {
  const kind = kindFor(content, part);
  const view = sectionView(content, part);
  const copies = content.objects?.filter((item) => item.part === part).length ?? 0;
  const layout =
    kind === "hero" ||
    (kind === "about" && part !== "hero" && hasContent(content, part)) ||
    (kind === "reviews" && !!view.reviews?.length) ||
    (kind === "projects" && view.projects.length > 0) ||
    (kind === "services" && view.services.length > 0);
  return {
    kind,
    images: ["hero", "about", "career", "services", "projects", "schedule"].includes(kind),
    gallery: kind === "projects",
    layout,
    duplicate:
      repeatable.some((id) => id === kind) &&
      (content.blocks?.length ?? 0) < MAX_BLOCKS &&
      (kind !== "projects" || photoCount(content) + view.projects.length <= MAX_PHOTOS) &&
      (content.objects?.length ?? 0) + copies <= MAX_OBJECTS,
    remove: kind !== "hero",
  };
}

export function slideTypes(content: SiteContent): PageSection[] {
  const existing = editorSections(content);
  const kinds: PageSection[] =
    (content.blocks?.length ?? 0) < MAX_BLOCKS
      ? repeatable.filter((kind) => kind !== "projects" || photoCount(content) < MAX_PHOTOS)
      : [];
  if (!existing.includes("schedule")) kinds.push("schedule");
  if (!existing.includes("contact")) kinds.push("contact");
  return kinds;
}

export function insertSlide(original: SiteContent, kind: PageSection, after: SitePart, copy?: SectionId) {
  const c = onePage(original);
  const at = editorSections(c);
  if (after !== "hero" && !at.includes(after)) throw new Error("슬라이드를 추가할 위치를 다시 골라 주세요.");
  if (kind === "schedule" && at.includes(kind))
    throw new Error("일정(달력)은 한 홈페이지에 하나만 추가할 수 있어요.");
  if (!slideTypes(c).includes(kind)) throw new Error("추가할 수 있는 슬라이드 형식을 다시 골라 주세요.");
  const nav = navigationFor(c);
  const order = sectionOrder(c);
  const index = after === "hero" ? 0 : order.indexOf(after) + 1;
  let content: SiteContent, id: SectionId;
  if (kind === "schedule" || kind === "contact") {
    id = kind;
    const nextOrder = [...order];
    nextOrder.splice(index, 0, id);
    const groups = { ...nav.groups };
    delete groups[id];
    content = {
      ...c,
      ...(kind === "schedule" && { scheduleView: "calendar" as const }),
      navigation: {
        ...nav,
        order: nextOrder.filter((key, i) => key !== id || i === index),
        hidden: nav.hidden.filter((key) => key !== id),
        included: [...new Set([...(nav.included ?? []), id])],
        ...(nav.groups && { groups }),
      },
    };
  } else {
    if (copy && kindFor(c, copy) !== kind) throw new Error("복사할 슬라이드를 다시 골라 주세요.");
    ({ content, id } = insertSection(c, kind, after, copy));
  }
  return { content, id };
}

export const slideNames: Record<PageSection, string> = {
  about: "사진과 글",
  projects: "사진 갤러리",
  services: "서비스 · 요금",
  career: "이력 · 연혁",
  reviews: "후기",
  faq: "자주 묻는 질문",
  schedule: "일정(달력)",
  contact: "연락처와 문의",
};

export function slideTypeName(content: SiteContent, id: SlideLabel) {
  if (id === "menu") return "상단 메뉴";
  const kind = kindFor(content, id);
  return kind === "hero" ? "대표 화면" : slideNames[kind];
}

type RowInsertion = {
  label: string;
  field: string;
  append?: (view: SiteContent) => SiteContent;
};

// The canvas and inspector share the same row limits, shapes and field targets.
// Gallery and event entries require a real upload or a validated date first.
export function nextItem(c: SiteContent, part: SitePart): RowInsertion | undefined {
  const v = sectionView(c, part);
  switch (kindFor(c, part)) {
    case "hero":
      if ((v.highlights?.length ?? 0) < 4)
        return {
          label: "핵심 정보 추가",
          field: "highlights." + (v.highlights?.length ?? 0) + ".value",
          append: (old) => {
            const rows = old.highlights ?? [];
            if (rows.length >= 4) return old;
            return { ...old, highlights: [...rows, { value: "", label: "" }] };
          },
        };
      break;
    case "services":
      if (v.services.length < 6)
        return {
          label: "항목 추가",
          field: "services." + v.services.length + ".title",
          append: (old) => ({
            ...old,
            services: [...old.services, { id: crypto.randomUUID(), title: "", description: "" }],
          }),
        };
      break;
    case "career":
      if ((v.career?.length ?? 0) < 10)
        return {
          label: "이력 추가",
          field: "career." + (v.career?.length ?? 0) + ".title",
          append: (old) => ({ ...old, career: [...(old.career ?? []), { period: "", title: "" }] }),
        };
      break;
    case "faq":
      if ((v.faq?.length ?? 0) < 16)
        return {
          label: "질문 추가",
          field: "faq." + (v.faq?.length ?? 0) + ".question",
          append: (old) => ({ ...old, faq: [...(old.faq ?? []), { question: "", answer: "" }] }),
        };
      break;
    case "reviews":
      if ((v.reviews?.length ?? 0) < 12)
        return {
          label: "후기 추가",
          field: "reviews." + (v.reviews?.length ?? 0) + ".quote",
          append: (old) => ({
            ...old,
            reviews: [...(old.reviews ?? []), { author: "", role: "", quote: "" }],
          }),
        };
      break;
    case "projects":
      if (photoCount(c) < MAX_PHOTOS) return { label: "갤러리에 사진 추가", field: "addPhotos" };
      break;
    case "schedule":
      if ((v.schedule?.length ?? 0) < MAX_EVENTS) return { label: "일정 추가", field: "addEvent" };
  }
}
