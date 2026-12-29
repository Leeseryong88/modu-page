import { z } from "zod";
import { contentSchema, type SiteContent } from "./schema";
import { eventSchema } from "./site-structure";
import { isIndustryTitle, type IndustryTitle } from "./site-recipes";
import { newSlugError } from "./domains";

export const startPreferences = z.object({
  mood: z.enum(["auto", "calm", "warm", "bold", "classic"]).optional(),
  priority: z.enum(["auto", "contact", "about", "services", "projects", "schedule"]).optional(),
  // Keep a chosen template separate from the job title the owner displays.
  template: z.custom<IndustryTitle | "직접 입력">((value) =>
    typeof value === "string" && (value === "직접 입력" || isIndustryTitle(value))).optional(),
  captions: z.array(z.string().trim().max(50)).max(12).optional(),
  // Ordered like the upload list. A UUID refers to an entered item, never a media path.
  photoTargets: z.array(z.union([z.enum(["auto", "about", "projects"]), z.string().uuid()])).max(12).optional(),
  about: z.string().trim().max(1000).optional(),
  phone: z.string().trim().max(24).optional(),
  event: z.object({
    id: z.string().uuid(), title: z.string().trim().max(70),
    date: z.string().max(10), start: z.string().max(5), place: z.string().trim().max(80),
  }).strict().optional(),
  address: z.string().trim().max(200).optional(),
  hours: z.string().trim().max(100).optional(),
  offers: z.array(z.object({
    id: z.string().uuid(),
    title: z.string().trim().max(30),
    meta: z.string().trim().max(80),
    description: z.string().trim().max(400),
  }).strict()).max(6).refine((items) => new Set(items.map((item) => item.id)).size === items.length).optional(),
}).strict();

export const progressSchema = z
  .object({
    name: z.string().trim().min(1).max(30),
    specialty: z.string().trim().max(60),
    tagline: z.string().trim().max(80),
    preferences: startPreferences.optional(),
  })
  .strict();
export type Identity = z.infer<typeof progressSchema>;
export type StartPreferences = z.infer<typeof startPreferences>;

export function firstEvent(row: StartPreferences["event"]) {
  if (!row || !(row.title.trim() || row.date || row.start || row.place.trim())) return;
  return eventSchema.safeParse({
    ...row, until: "", end: "", detail: "", url: "", status: "notice",
  });
}

// Half-typed numbers and incomplete schedules survive a tab refresh. Only
// the complete, validated form may cross the sign-in and server boundaries.
export function guideIssue(prefs?: StartPreferences) {
  const event = firstEvent(prefs?.event);
  if (event && !event.success)
    return { step: "schedule", field: !prefs?.event?.title.trim() ? "event-title" : !prefs.event.date ? "event-date" : "event-start",
      message: "일정 이름과 날짜를 함께 입력하고 시작 시각을 확인해 주세요." } as const;
  if (prefs?.phone && !contentSchema.shape.phone.safeParse(prefs.phone).success)
    return { step: "visit", field: "phone", message: "전화번호는 숫자 8~15자리로 입력해 주세요. 괄호와 하이픈도 쓸 수 있어요." } as const;
}
export const identitySchema = progressSchema.superRefine((value, ctx) => {
  const issue = guideIssue(value.preferences);
  if (issue) ctx.addIssue({ code: "custom", message: issue.message, path: ["preferences", issue.field] });
});

export function personalize(content: SiteContent, identity: Identity): SiteContent {
  // Keep the layout and photography without attributing a sample CV to a real person.
  return {
    ...content,
    name: identity.name,
    specialty: identity.specialty,
    tagline: identity.tagline,
    sectionPhotos: {},
    actions: [],
    highlights: [],
    reviews: [],
    faq: [],
    about: "",
    career: [],
    schedule: [],
    services: [],
    projects: [],
    navigation: content.navigation
      ? { ...content.navigation, names: {} }
      : {
          mode: "scroll",
          names: {},
          order: ["about", "career", "services", "projects", "schedule"],
          hidden: [],
        },
    region: "",
    hours: "",
    headings: {
      servicesTitle: "전문 분야",
      projectsTitle: "주요 작업",
      contactTitle: "협업 및 문의",
      contactIntro: "함께하고 싶은 일을 알려주세요.",
    },
  };
}

export function suggestedAddress(name: string, fallback: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 30)
    .replace(/^-|-$/g, "");
  if (!newSlugError(slug)) return slug;
  const suffix = fallback
    .replace(/[^a-z0-9]/gi, "")
    .slice(-6)
    .toLowerCase();
  return suffix ? "page-" + suffix : "";
}
