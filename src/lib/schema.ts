import {
  blockId,
  sectionId,
  MAX_BLOCKS,
  repeatable,
  sectionView,
  MAX_PHOTOS,
  scheduleSchema,
  navigationSchema,
  gallerySchema,
  onlyVisible,
} from "./site-structure";
import { z } from "zod";
import { MAX_OBJECTS } from "./canvas-objects";
import type { GuideState } from "./editor-guide";
import { experienceKeys } from "./experience";
import { coverArtKeys } from "./cover-art";
import { SHARE_TITLE_LIMIT, SHARE_DESCRIPTION_LIMIT } from "./sharing";
import { DEFAULT_LAYOUT } from "./section-layouts";
export const INDUSTRIES = [
  "이력서·포트폴리오",
  "프리랜서·창작자",
  "전문가·상담",
  "클래스·교육",
  "모임·커뮤니티",
  "행사·프로젝트",
  "카페",
  "꽃집",
  "음식점",
  "미용·네일",
  "펜션·숙박",
  "공방",
  "사진작가",
  "기업",
  "이사·운송",
  "인테리어",
  "도배·장판",
  "설비",
  "청소",
  "기타",
] as const;
const text = (max: number) => z.string().trim().max(max, `${max}자 이내로 입력해주세요.`);
import { safeHttpUrl } from "./http-url";
export { safeHttpUrl } from "./http-url";
export function kakaoUrl(value: string) {
  if (!safeHttpUrl(value)) return false;
  const { hostname, protocol } = new URL(value);
  return protocol === "https:" && ["pf.kakao.com", "open.kakao.com", "qr.kakao.com"].includes(hostname);
}
const url = text(2000).refine(
  (v) => !v || safeHttpUrl(v),
  "http:// 또는 https://로 시작하는 올바른 주소를 입력해주세요.",
);
export const imageCropSchema = z
  .object({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    zoom: z.number().min(1).max(3),
    fit: z.enum(["cover", "contain"]),
  })
  .strict();
export type ImageCrop = z.infer<typeof imageCropSchema>;
export const imageSchema = z
  .object({
    id: z.string().uuid(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    crop: imageCropSchema.optional(),
  })
  .strict();
const frame = {
  id: z.uuid(),
  part: z.union([sectionId,z.literal("hero")]),
  x: z.number().min(0).max(95),
  y: z.number().min(0).max(99.9),
  width: z.number().min(5).max(100),
  height: z.number().min(0.1).max(100),
};
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
export const canvasObjectSchema = z.discriminatedUnion("type", [
  z.object({ ...frame, type:z.literal("image"), image:imageSchema, alt:text(120), round:z.number().min(0).max(50) }).strict(),
  z.object({ ...frame, type:z.literal("text"),text:z.string().max(300),color:hex,fill:hex.nullable(),
    size:z.number().int().min(12).max(128), bold:z.boolean(),align:z.enum(["left","center","right"]) }).strict(),
]).refine((value)=>value.x + value.width <= 100.000001 && value.y + value.height <= 100.000001,
  "사진이나 글상자가 영역을 벗어났어요.");
export type CanvasObject = z.infer<typeof canvasObjectSchema>;

const templateStyle = z.enum([
  "split",
  "centered",
  "cover",
  "editorial",
  "cinema",
  "ocean",
  "studio",
  "motion",
  "press",
  "bloom",
  "archive",
  "noir",
]);

const fields = z
  .object({
    designVersion: z.literal(2).optional(),
    experience: z.enum(experienceKeys).optional(),
    subtleMotion: z.boolean().optional(),
    featureGallery: z.boolean().optional(),
    featureGalleryCount: z.number().int().min(1).max(MAX_PHOTOS).optional(),
    featureGalleryStyle: z.enum(["course", "petals"]).optional(),
    textCover: z.boolean().optional(),
    coverArt: z.enum(coverArtKeys).optional(),
    finish: z.object({
      spacing: z.enum(["compact","regular","roomy"]),
      shade: z.boolean(),
      longTitle: z.boolean(),
    }).strict().optional(),
    aboutLayout: z.enum(["left", "right", "center", "backdrop", "vertical", "text"]).optional(),
    sharing: z
      .object({
        title: text(SHARE_TITLE_LIMIT).optional(),
        description: text(SHARE_DESCRIPTION_LIMIT).optional(),
        image: imageSchema.nullable().optional(),
      })
      .strict()
      .optional(),
    actions: z
      .array(
        z
          .object({
            label: text(24),
            target: z.union([sectionId, z.literal("external")]),
            url: text(1200)
              .refine(
                (value) => !value || (safeHttpUrl(value) && /^https:\/\//i.test(value)),
                "https://로 시작하는 주소를 입력하세요.",
              )
              .optional(),
          })
          .strict(),
      )
      .max(2)
      .optional(),
    highlights: z
      .array(z.object({ value: text(20), label: text(36) }).strict())
      .max(4)
      .optional(),
    reviews: z
      .array(z.object({ author: text(45), quote: text(450), role: text(60) }).strict())
      .max(12)
      .optional(),
    faq: z
      .array(z.object({ question: text(100), answer: text(800) }).strict())
      .max(16)
      .optional(),
    reviewLayout: z.enum(["cards", "spotlight"]).optional(),
    serviceLayout: z.enum(["auto", "cards", "rows"]).optional(),
    typography: z.enum(["default", "serif", "sans"]).optional(),
    navigation: navigationSchema.optional(),
    gallery: gallerySchema.optional(),
    schedule: scheduleSchema.optional(),
    scheduleView: z.literal("calendar").optional(),
    // Only the default for newly created events. Existing dates keep their own purpose.
    schedulePurpose: z.enum(["share", "booking"]).optional(),
    illustrate: z.boolean().optional(),
    sectionPhotos: z
      .object({
        about: imageSchema.nullable().optional(),
        career: imageSchema.nullable().optional(),
        schedule: imageSchema.nullable().optional(),
      })
      .strict()
      .optional(),
    specialty: text(60).optional(),
    career: z
      .array(z.object({ period: text(30), title: text(100), detail: text(300).optional() }).strict())
      .max(10)
      .optional(),
    name: text(30),
    heroTitle: text(60).optional(),
    subtitle: text(100).optional(),
    heroAlign: z.enum(["left", "center", "right"]).optional(),
    heroShade: z.number().int().min(0).max(80).optional(),
    industry: z.union([z.enum(INDUSTRIES), z.literal("")]),
    region: text(50),
    tagline: text(80),
    about: text(1000),
    phone: text(24).refine(
      (v) =>
        !v || (/^\+?[\d\s()-]+$/.test(v) && v.replace(/\D/g, "").length >= 8 && v.replace(/\D/g, "").length <= 15),
      "전화번호를 확인해주세요.",
    ),
    kakao: text(2000).refine(
      (v) => !v || kakaoUrl(v),
      "https://로 시작하는 카카오톡 채널 또는 채팅 주소를 입력해주세요.",
    ),
    address: text(200),
    email: text(254).refine((v) => !v || z.email().safeParse(v).success, "이메일 주소를 확인해주세요.").optional(),
    businessInfo: text(400).optional(),
    hours: text(100),
    inquiryEnabled: z.boolean().default(true),
    links: z.array(z.object({ id: z.string().uuid(), label: text(40), url }).strict()).max(3),
    hero: imageSchema.nullable(),
    logo: imageSchema.nullable(),
    heroPosition: z.enum(["center", "top", "bottom"]),
    color: z.enum(["navy", "green", "brown", "terracotta", "charcoal"]),
    layout: z
      .object({
        top: templateStyle.default(DEFAULT_LAYOUT.top),
        // Old pages use the cover style for the entire page. Only a
        // separate cover choice needs to remember the surrounding theme.
        theme: templateStyle.optional(),
        middle: z.enum(["cards", "gallery", "story", "list"]).default(DEFAULT_LAYOUT.middle),
        bottom: z.enum(["classic", "compact", "card", "banner"]).default(DEFAULT_LAYOUT.bottom),
      })
      .strict()
      .default(DEFAULT_LAYOUT),
    services: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            title: text(30),
            description: text(400),
            meta: text(80).optional(),
            image: imageSchema.nullable().optional(),
          })
          .strict(),
      )
      .max(6),
    projects: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            image: imageSchema.nullable(),
            title: text(50),
            description: text(400),
            story: text(900).optional(),
            beforeId: z.string().uuid().optional(),
            meta: text(80).optional(),
          })
          .strict(),
      )
      .max(MAX_PHOTOS),
    headings: z
      .object({
        reviewsTitle: text(60).optional(),
        reviewsIntro: text(300).optional(),
        faqTitle: text(60).optional(),
        faqIntro: text(300).optional(),
        careerTitle: text(60).optional(),
        careerIntro: text(300).optional(),
        servicesIntro: text(300).optional(),
        projectsIntro: text(300).optional(),
        scheduleTitle: text(60).optional(),
        scheduleIntro: text(300).optional(),
        aboutKicker: text(30).optional(),
        aboutTitle: text(60).optional(),
        servicesKicker: text(30).optional(),
        servicesTitle: text(60).optional(),
        projectsKicker: text(30).optional(),
        projectsTitle: text(60).optional(),
        contactKicker: text(30).optional(),
        contactTitle: text(80).optional(),
        contactIntro: text(200).optional(),
        contactActionTitle: text(40).optional(),
        contactActionText: text(100).optional(),
        inquiryKicker: text(30).optional(),
        inquiryTitle: text(80).optional(),
        inquiryIntro: text(200).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
// Repeatable sections can carry their own copy and presentation, never
// another site's contact, publishing metadata or nested sections.
const blockData = fields
  .pick({
    about: true,
    aboutLayout: true,
    sectionPhotos: true,
    career: true,
    services: true,
    serviceLayout: true,
    projects: true,
    gallery: true,
    featureGallery: true,
    featureGalleryCount: true,
    featureGalleryStyle: true,
    reviews: true,
    reviewLayout: true,
    faq: true,
    headings: true,
  })
  .partial();
const block = z
  .object({ id: blockId, kind: z.enum(repeatable), data: blockData })
  .strict()
  .superRefine(({ kind, data }, ctx) => {
    const allowed = [
      kind,
      "headings",
      {
        about: "aboutLayout",
        career: "",
        services: "serviceLayout",
        projects: "gallery",
        reviews: "reviewLayout",
        faq: "",
      }[kind],
    ];
    if (kind === "career" || kind === "about") allowed.push("sectionPhotos");
    if (kind === "projects") allowed.push("featureGallery", "featureGalleryCount", "featureGalleryStyle");
    const invalid =
      data[kind] === undefined ||
      Object.keys(data).some((k) => !allowed.includes(k)) ||
      Object.keys(data.headings ?? {}).some((k) => !k.startsWith(kind)) ||
      Object.keys(data.sectionPhotos ?? {}).some((k) => k !== kind);
    if (invalid) ctx.addIssue({ code: "custom", message: "추가한 영역의 내용을 확인해 주세요." });
  });
export const contentSchema = fields
  .extend({
    blocks: z.array(block).max(MAX_BLOCKS).optional(),
    objects: z.array(canvasObjectSchema).max(MAX_OBJECTS).optional(),
    surfaces: z.partialRecord(z.union([sectionId, z.literal("hero")]), z.enum(["paper", "soft", "ink"])).optional(),
  })
  .superRefine((c, ctx) => {
    const ids = new Set(c.blocks?.map((b) => b.id));
    const refs = [
      ...(c.navigation?.order ?? []),
      ...(c.navigation?.hidden ?? []),
      ...(c.navigation?.pendingRemoval ?? []),
      ...(c.navigation?.menuHidden ?? []),
      ...(c.navigation?.pageHidden ?? []),
      ...(c.navigation?.included ?? []),
      ...Object.keys(c.navigation?.groups ?? {}),
      ...Object.values(c.navigation?.groups ?? {}),
      ...Object.keys(c.navigation?.names ?? {}),
      ...Object.keys(c.surfaces ?? {}),
      ...(c.objects?.map((item)=>item.part) ?? []),
      ...(c.actions?.map((a) => a.target) ?? []),
    ];
    if (
      ids.size !== (c.blocks?.length ?? 0) ||
      new Set(c.objects?.map((item)=>item.id)).size !== (c.objects?.length ?? 0) ||
      c.navigation?.pendingRemoval?.some((id) => !c.navigation?.hidden.includes(id)) ||
      c.blocks?.some((b) => !c.navigation?.order.includes(b.id)) ||
      Object.values(c.navigation?.groups ?? {}).some((id) => id && c.navigation?.groups?.[id]) ||
      refs.some((id) => id?.startsWith("block-") && !ids.has(id as `block-${string}`))
    ) {
      ctx.addIssue({ code: "custom", path: ["navigation"], message: "영역 순서와 연결된 버튼을 확인해 주세요." });
    }
    const photos = (c.blocks ?? []).reduce((n, b) => n + (b.data.projects?.length ?? 0), c.projects.length);
    if (photos > MAX_PHOTOS)
      ctx.addIssue({
        code: "custom",
        path: ["projects"],
        message: "전체 갤러리에 사진을 60장까지 넣을 수 있어요.",
      });
  });
// A half-typed phone number or URL must survive a reload in the same tab.
// Only these editable strings are relaxed. The API still uses contentSchema.
export const recoveryContentSchema = contentSchema.safeExtend({
  email: text(254).optional(),
  phone: text(24),
  kakao: text(2000),
  links: z.array(fields.shape.links.element.extend({ url: text(2000) })).max(3),
  actions: z
    .array(fields.shape.actions.unwrap().element.extend({ url: text(1200).optional() }))
    .max(2)
    .optional(),
});
export type ExtraSection = z.infer<typeof block>;
export type HeadingKey = keyof NonNullable<SiteContent["headings"]>;
export type SiteContent = z.infer<typeof contentSchema>;
export type SiteImage = z.infer<typeof imageSchema>;
export const EMPTY_CONTENT: SiteContent = {
  designVersion: 2,
  name: "",
  industry: "",
  region: "",
  tagline: "",
  about: "",
  phone: "",
  kakao: "",
  address: "",
  hours: "",
  inquiryEnabled: true,
  links: [],
  hero: null,
  logo: null,
  heroPosition: "center",
  color: "charcoal",
  layout: { top: "cinema", middle: "list", bottom: "compact" },
  services: [],
  projects: [],
};
export { RESERVED_SLUGS, slugError } from "./domains";
export type ValidationIssue = { path: string; message: string; step: number };
export function fieldStep(path: string) {
  return /^(hero|logo|services|projects)/.test(path)
    ? 1
    : path === "inquiryEnabled"
      ? 2
      : path === "color"
        ? 3
        : path === "slug"
          ? 4
          : 0;
}
export function publishIssues(draft: SiteContent): ValidationIssue[] {
  const content = onlyVisible(draft);
  const issues: ValidationIssue[] = [];
  const required = {
    name: "이름 또는 페이지 이름을 입력해주세요.",
    industry: "페이지 용도를 선택해주세요.",
    tagline: "한 줄 소개를 입력해주세요.",
    hero: "대표 이미지를 등록해주세요.",
  };
  for (const [path, message] of Object.entries(required))
    if (!(path === "hero" && content.textCover) && !content[path as keyof SiteContent])
      issues.push({ path, message, step: fieldStep(path) });
  function requiredRow(path: string, value: string | undefined, label: string) {
    if (!value?.trim()) issues.push({ path, message: label + " 항목을 채우거나 삭제해 주세요.", step: 1 });
  }
  draft.actions?.forEach((row, i) => {
    if (row.target !== "external" && draft.navigation?.hidden.includes(row.target)) return;
    requiredRow(`actions.${i}.label`, row.label, `${i + 1}번째 표지 버튼 이름`);
    if (row.target === "external") requiredRow(`actions.${i}.url`, row.url, `${i + 1}번째 표지 버튼의 외부 링크`);
  });
  content.highlights?.forEach((row, i) => {
    requiredRow(`highlights.${i}.value`, row.value, `${i + 1}번째 핵심 정보의 값`);
    requiredRow(`highlights.${i}.label`, row.label, `${i + 1}번째 핵심 정보의 설명`);
  });
  content.reviews?.forEach((row, i) => {
    requiredRow(`reviews.${i}.quote`, row.quote, `${i + 1}번째 후기 내용`);
    requiredRow(`reviews.${i}.author`, row.author, `${i + 1}번째 후기 작성자 이름`);
  });
  content.faq?.forEach((row, i) => {
    requiredRow(`faq.${i}.question`, row.question, `${i + 1}번째 질문`);
    requiredRow(`faq.${i}.answer`, row.answer, `${i + 1}번째 답변`);
  });
  content.career?.forEach((row, i) => {
    if (!row.title.trim())
      issues.push({
        path: `career.${i}.title`,
        message: `${i + 1}번째 경력의 내용을 입력하거나 항목을 삭제해주세요.`,
        step: 1,
      });
  });
  content.services.forEach((s, i) => {
    if (!s.title)
      issues.push({
        path: `services.${i}.title`,
        message: `${i + 1}번째 서비스명을 입력하거나 항목을 삭제해주세요.`,
        step: 1,
      });
  });
  content.projects.forEach((p, i) => {
    if (!p.title)
      issues.push({ path: `projects.${i}.title`, message: `${i + 1}번째 사진의 제목을 입력해주세요.`, step: 1 });
    if (!p.image)
      issues.push({
        path: `projects.${i}.image`,
        message: `${i + 1}번째 사진을 등록하거나 항목을 삭제해주세요.`,
        step: 1,
      });
  });
  content.links.forEach((l, i) => {
    if (!l.label || !l.url)
      issues.push({
        path: `links.${i}.${!l.label ? "label" : "url"}`,
        message: `${i + 1}번째 외부 링크 이름과 주소를 모두 입력하거나 삭제해주세요.`,
        step: 0,
      });
  });
  for (const block of content.blocks ?? []) {
    const view = sectionView(content, block.id);
    const index = draft.blocks?.findIndex((b) => b.id === block.id);
    for (const issue of publishIssues({ ...view, blocks: [], navigation: undefined })) {
      if (issue.path.split(".")[0] === block.kind)
        issues.push({ ...issue, path: `blocks.${index}.data.${issue.path}` });
    }
  }
  return issues;
}
// Preserve the order of placements, including duplicated sections. The
// published image route also needs the original dimensions to select a file.
export function placedImages(content: SiteContent) {
  return [
    content.hero,
    content.logo,
    content.sharing?.image,
    ...(content.objects ?? []).map((item)=>item.type==="image" ? item.image : undefined),
    ...Object.values(content.sectionPhotos ?? {}),
    ...content.services.map((s) => s.image),
    ...content.projects.map((p) => p.image),
    ...(content.blocks ?? []).flatMap(({ data }) => [
      ...Object.values(data.sectionPhotos ?? {}),
      ...(data.services?.map((s) => s.image) ?? []),
      ...(data.projects?.map((p) => p.image) ?? []),
    ]),
  ].filter((image): image is SiteImage => !!image?.id);
}
export function imageIds(content: SiteContent) {
  return [...new Set(placedImages(content).map((image) => image.id))];
}
export type VersionMeta = {
  id: string;
  createdAt:string;
  reason:"manual"|"published"|"replaced"|"restored";
  name:string;
  photos:number;
  revision:number;
};
export const VERSION_LIMIT=8;
export type SiteRecord = {
  addressId?: string;
  addressChangedAt?: number;
  publicationCheck?: { policy: string; at: string; revision: number };
  versions?: VersionMeta[];
  statsEnabled?: boolean;
  sample?: string;
  // Only on the private record. Public documents contain no example or work-in-progress metadata.
  exampleOrigin?: {
    slug?: string;
    images: string[];
    personalized: boolean;
    baseline?: SiteContent;
    industry?: string;
  };
  guide?: GuideState;
  lastDraftWrite?: string;
  ownerId: string;
  draft: SiteContent;
  draftSlug: string;
  published: SiteContent | null;
  slug: string | null;
  accessUntil?: number;
  status: "draft" | "published" | "private";
  revision: number;
  savedAt: string | null;
  firstPublishedAt: string | null;
  publishedAt: string | null;
};
export type PublicSite = {
  exampleFields?: string[];
  accessUntil?: number;
  statsEnabled?: boolean;
  ownerId: string;
  slug: string;
  content: SiteContent;
  firstPublishedAt: string;
  publishedAt: string;
};
