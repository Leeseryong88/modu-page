import { z } from "zod";
import { datesFor, daysBetween, timesFor } from "./booking-plan";
import { restoreSection } from "./section-edit";
import { isBusiness } from "./business-copy";
import type { SiteContent, SiteImage } from "./schema";
import {
  MAX_PHOTOS,
  MAX_EVENTS,
  MAX_BLOCKS,
  classicPanes,
  paneKeys,
  navigationFor,
  type Pane,
  type SitePart,
} from "./page-model";
export * from "./page-model";

export const blockId = z.templateLiteral(["block-", z.uuid()]);
export const sectionId = z.union([z.enum([...paneKeys, "contact"]), blockId]);
const unique = (list: string[]) => new Set(list).size === list.length;
const ids = z
  .array(sectionId)
  .max(paneKeys.length + 1 + MAX_BLOCKS)
  .refine(unique);
export const navigationSchema = z
  .object({
    mode: z.enum(["scroll", "tabs"]),
    order: ids.refine((order) => classicPanes.every((p) => order.includes(p))),
    hidden: ids,
    // Only these explicitly selected sections may be purged at completion.
    // Older drafts can contain hidden sections the owner never deleted.
    pendingRemoval: ids.refine((list) => list.length > 0).optional(),
    menuHidden: ids.optional(),
    // A page is a section with optional children. Existing tab menus still
    // show all pages unless the owner explicitly hides a page link.
    pageHidden: ids.optional(),
    groups: z.partialRecord(sectionId, sectionId).optional(),
    included: ids.optional(),
    names: z.partialRecord(sectionId, z.string().trim().max(12)),
  })
  .strict();
export type Navigation = z.infer<typeof navigationSchema>;
export const gallerySchema = z.enum(["classic", "tiles", "masonry", "feature", "strip", "journal"]);
const time = z.union([z.literal(""), z.iso.time({ precision: -1 })]);
const weekdays = z.array(z.number().int().min(0).max(6)).min(1, "운영할 요일을 선택하세요.").max(7)
  .refine((list) => new Set(list).size === list.length);
const excluded = z.array(z.iso.date()).max(60, "쉬는 날은 최대 60일까지 지정할 수 있어요.").refine(unique).optional();
const bookingPlan = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("repeat"), weekdays, excluded }).strict(),
  z.object({ kind: z.literal("stay"), excluded }).strict(),
  z.object({ kind: z.literal("slots"), weekdays, excluded,
    minutes: z.number().int().min(15).max(480) }).strict(),
]);
export const eventSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1, "일정 이름을 입력하세요.").max(70),
    date: z.iso.date("날짜를 선택하세요."),
    until: z.union([z.literal(""), z.iso.date()]),
    start: time,
    end: time,
    place: z.string().trim().max(80),
    detail: z.string().trim().max(300),
    url: z
      .string()
      .trim()
      .max(500)
      .refine((value) => {
        if (!value) return true;
        try {
          const u = new URL(value);
          return u.protocol === "https:" && !u.username && !u.password;
        } catch {
          return false;
        }
      }, "안내 링크는 https://로 시작하는 주소를 입력하세요."),
    status: z.enum(["open", "closed", "notice"]),
    bookingPlan: bookingPlan.optional(),
    bookingCapacity: z.number().int("정원은 정수로 입력해 주세요.").min(1, "정원은 1명 이상이어야 해요.").max(999, "정원은 최대 999명이에요.").optional(),
  })
  .strict()
  .refine((e) => !e.until || e.until >= e.date, {
    message: "마지막 날짜는 시작일 이후로 정해주세요.",
    path: ["until"],
  })
  .refine((e) => !e.end || (e.start && ((e.until && e.until > e.date) || e.start < e.end)), {
    message: "시작 시각을 입력하고 종료 시각을 확인하세요.",
    path: ["end"],
  })
  .superRefine((e, ctx) => {
    const plan = e.bookingPlan;
    if (!plan) return;
    const invalid = (message: string) => ctx.addIssue({ code: "custom", path: ["bookingPlan"], message });
    if (!e.bookingCapacity) return invalid("예약 정원을 입력하세요.");
    if (!e.until || daysBetween(e.date, e.until) > 365) return invalid("운영 종료일을 시작일로부터 365일 이내로 정해 주세요.");
    if (plan.kind === "stay" && (e.until <= e.date || !e.start || !e.end || e.end > e.start))
      return invalid("1박 이상 운영하고 퇴실 시각은 입실 시각과 같거나 이르게 정해 주세요.");
    if (plan.kind !== "stay" && (!e.start || !e.end || e.end <= e.start || !timesFor(e).length))
      return invalid("같은 날 안에서 한 회 이상 예약할 수 있도록 시작과 종료 시각을 정해 주세요.");
    if (plan.excluded?.some((d) => d < e.date || d > e.until || (plan.kind === "stay" && d === e.until)))
      return invalid("쉬는 날은 운영 기간 안에서 지정하세요.");
    if (!datesFor(e).length) invalid("선택한 기간에 운영일이 없어요. 요일이나 쉬는 날을 확인하세요.");
  });
export const scheduleSchema = z
  .array(eventSchema)
  .max(MAX_EVENTS)
  .refine((list) => new Set(list.map((e) => e.id)).size === list.length);
export type SiteEvent = z.infer<typeof eventSchema>;

export function reveal(c: SiteContent, key: Pane) {
  return restoreSection(c, key);
}

export function appendPhotos(c: SiteContent, images: SiteImage[]) {
  const seen = new Set(c.projects.map((item) => item.image?.id));
  const fresh = images
    .filter((image) => !seen.has(image.id) && seen.add(image.id))
    .slice(0, MAX_PHOTOS - c.projects.length);
  return {
    ...c,
    projects: [
      ...c.projects,
      ...fresh.map((image, i) => ({
        id: crypto.randomUUID(),
        title: `${isBusiness(c.industry) ? "사진" : "작업"} ${String(c.projects.length + i + 1).padStart(2, "0")}`,
        description: "",
        image,
      })),
    ],
  };
}

export const designs = [
  {
    id: "cinema",
    name: "시네마",
    hint: "인물과 이야기를 담은 한 페이지",
    gallery: "classic",
    color: "charcoal",
    layout: { top: "cinema", middle: "list", bottom: "compact" },
  },
  {
    id: "ocean",
    name: "오션",
    hint: "활동 사진과 일정을 담은 클래스",
    gallery: "tiles",
    color: "navy",
    layout: { top: "ocean", middle: "gallery", bottom: "banner" },
  },
  {
    id: "studio",
    name: "스튜디오",
    hint: "작품을 먼저 보여주는 포트폴리오",
    gallery: "masonry",
    color: "brown",
    layout: { top: "studio", middle: "story", bottom: "compact" },
  },
  {
    id: "motion",
    name: "모션",
    hint: "수업 소개와 상담 신청을 담은 코치 사이트",
    gallery: "tiles",
    color: "green",
    layout: { top: "motion", middle: "cards", bottom: "banner" },
  },
] as const;
export const studioDesigns = [
  ...designs,
  {
    id: "press",
    name: "프레스",
    hint: "큰 제목 아래 펼쳐지는 사진과 매거진",
    gallery: "journal",
    color: "terracotta",
    layout: { top: "press", middle: "story", bottom: "classic" },
  },
  {
    id: "bloom",
    name: "블룸",
    hint: "부드러운 곡선과 따뜻한 색감의 공방",
    gallery: "tiles",
    color: "green",
    layout: { top: "bloom", middle: "cards", bottom: "card" },
  },
  {
    id: "archive",
    name: "아카이브",
    hint: "선명한 그리드와 옆으로 넘기는 작품집",
    gallery: "strip",
    color: "navy",
    layout: { top: "archive", middle: "gallery", bottom: "compact" },
  },
  {
    id: "noir",
    name: "누아르",
    hint: "깊은 색감과 여백을 살린 브랜드 쇼케이스",
    gallery: "feature",
    color: "brown",
    layout: { top: "noir", middle: "list", bottom: "banner" },
  },
] as const;

// Cover rendering and responsive photo selection continue to use layout.top.
// Keep the rest of the site in its own theme when just the cover is changed.
export function applyCoverLayout(content: SiteContent, top: SiteContent["layout"]["top"]): SiteContent {
  if (top === content.layout.top) return content;
  const theme = content.layout.theme ?? content.layout.top;
  const layout = { ...content.layout, top };
  if (top === theme) delete layout.theme;
  else layout.theme = theme;
  return { ...content, layout };
}

export function applyDesign(content: SiteContent, design: (typeof studioDesigns)[number]): SiteContent {
  // Freeze the effective order before changing the legacy layout used to infer it.
  return {
    ...content,
    navigation: navigationFor(content),
    layout: design.layout,
    color: design.color,
    gallery: design.gallery,
  };
}
// Only explicit design choices opt a saved site into the new compositions.
export function applyStudioDesign(content: SiteContent, design: (typeof studioDesigns)[number]): SiteContent {
  return { ...applyDesign(content, design), designVersion: 2 };
}
export function partFor(path: string): SitePart {
  const field = path.replace(/^(headings|sectionPhotos)\./, "");
  return (
    paneKeys.find((id) => field.startsWith(id)) ??
    (/^(contact|inquiry|phone|address|hours|links|kakao|email|businessInfo)/.test(field) ? "contact" : "hero")
  );
}
