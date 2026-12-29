import { z } from "zod";
import { EXAMPLES, type BusinessExample } from "./examples";
import { artSource } from "./cover-art";
import { exampleIndustries, plans, professionLabel } from "./industry-guides";
import { industryStories } from "./industry-stories";
import { isIndustryTitle, recipes, setRecommendedOrder, type IndustryTitle } from "./site-recipes";
import { designExample, starters } from "./starter";
import { EMPTY_CONTENT, type SiteContent, type SiteImage } from "./schema";
import { labelFor, navigationFor, type PageSection } from "./page-model";
import { studioDesigns } from "./site-structure";

// The gallery, the confirmation screen and the server resolve the same edition.
// Never accept a browser-supplied image path or template document.
export const galleryExamples = [
  ...starters.map((s) => s.example),
  ...EXAMPLES.filter((e) => !starters.some((s) => s.example.slug === e.slug)),
];

// Show a photograph for photographic templates, and the cover illustration
// for a text-first template. Both come from the same source as the draft.
const industryExamples = new Map(
  galleryExamples.map((example) => [exampleIndustries[example.slug], example]),
);
export function industryThumbnail(title: IndustryTitle, art: Parameters<typeof artSource>[0]) {
  return industryExamples.get(title)?.hero ?? artSource(art);
}

export const selectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("example"), slug: z.string().regex(/^[a-z0-9-]{1,60}$/) }).strict(),
  z
    .object({
      kind: z.literal("industry"),
      title: z.string().refine(isIndustryTitle),
      specialty: z.string().trim().max(60),
    })
    .strict(),
  z.object({ kind: z.literal("custom"), specialty: z.string().trim().min(1).max(60) }).strict(),
]);
export type TemplateSelection = z.infer<typeof selectionSchema>;

function appointment(title: string, detail: string): NonNullable<SiteContent["schedule"]> {
  // A stable demo date for a given month. This is never an actual registration link.
  const today = new Date();
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 12));
  return [
    {
      id: "00000000-0000-4000-8000-000000000501",
      date: date.toISOString().slice(0, 10),
      title,
      start: "14:00",
      end: "15:30",
      until: "",
      status: "notice",
      place: "장소는 개별 안내",
      detail,
      url: "",
    },
  ];
}

const pageOrder: Partial<Record<IndustryTitle, PageSection[]>> = {
  한의원: ["about", "services", "career", "projects", "faq", "contact"],
  영어학원: ["about", "career", "services", "schedule", "projects", "contact"],
  헬스장: ["projects", "career", "services", "schedule", "about", "contact"],
  법률사무소: ["about", "services", "career", "faq", "projects", "contact"],
  세무사무소: ["services", "about", "faq", "career", "projects", "contact"],
};

export function resolveTemplate(choice: TemplateSelection): BusinessExample | undefined {
  if (choice.kind === "example") return designExample(choice.slug);
  const custom = choice.kind === "custom";
  const title = custom ? "기업" : choice.title;
  if (!isIndustryTitle(title)) return;
  const recipe = recipes.find((r) => r.title === title)!;
  const plan = plans[title];
  const specialty = custom ? choice.specialty : professionLabel(title, choice.specialty);
  const model = industryExamples.get(title);
  const design = studioDesigns.find((d) => d.id === recipe.design)!;
  // The eight photographic designs already have distinct interactive galleries,
  // complete copy and navigation. Keep those carefully curated layouts.
  if (model && model.content.experience) {
    const c = structuredClone(model.content);
    if (specialty !== title) c.specialty = specialty;
    return { ...model, content: c };
  }
  const story = industryStories[title];
  if (!story) return;
  const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const imageSources: Record<string, string> = model ? { ...model.imageSources } : {};
  const picture = (index: number): SiteImage => {
    const image = { id: id(index + 30), width: 384, height: 384 };
    imageSources[image.id] = "/images/industries/" + recipe.art + "-" + (index + 1) + ".webp";
    return image;
  };
  const c: SiteContent = {
    ...EMPTY_CONTENT,
    layout: { ...design.layout },
    color: design.color,
    gallery: design.gallery,
    subtleMotion: true,
    typography: story.serif ? "serif" : "sans",
    name: custom ? specialty.slice(0, 30).replace(/[\uD800-\uDBFF]$/, "") : story.name,
    specialty,
    industry: custom ? "기타" : recipe.industry,
    tagline: recipe.headline,
    about: story.about,
    coverArt: custom ? "paper" : recipe.art,
    hero: model ? structuredClone(model.content.hero) : null,
    textCover: !model,
    services: story.offers.map((description, i) => ({
      id: id(i + 3),
      title: plan.examples[i],
      description,
      image: null,
    })),
    projects: model
      ? structuredClone(model.content.projects)
      : story.scenes.map((caption, i) => ({
          id: id(i + 6),
          title: caption,
          description: "",
          image: picture(i),
        })),
    serviceLayout: plan.path === "menu" || plan.path === "desk" ? "rows" : "cards",
  };
  const order = pageOrder[title] ?? recipe.order;
  const first = order[0];
  if (order.includes("schedule"))
    c.schedule = appointment(plan.event || plan.examples[0], recipe.ask || recipe.guide);
  if (story.team) c.career = story.team.map(([period, title, detail]) => ({ period, title, detail }));
  if (story.faq) c.faq = story.faq.map(([question, answer]) => ({ question, answer }));
  if (order.includes("reviews"))
    c.reviews = [{ author: "체험 고객", role: "예시 후기", quote: story.review! }];
  setRecommendedOrder(c, specialty, { ...recipe, order });
  const nav = navigationFor(c);
  if (story.teamTitle) nav.names.career = story.teamTitle;
  if (title === "영어학원") {
    nav.names.about = "교육 철학";
    c.headings = { ...c.headings, aboutTitle: "우리의 교육 철학" };
  }
  if (title === "한의원") {
    nav.names.projects = "둘러보기";
    c.headings = { ...c.headings, projectsTitle: "한의원 둘러보기" };
  }
  c.headings = {
    ...c.headings,
    ...(story.teamTitle && { careerTitle: story.teamTitle }),
    ...(c.schedule && { scheduleTitle: nav.names.schedule || "일정" }),
    projectsKicker:
      first === "projects" && (plan.path === "work" || plan.path === "stay") ? "GALLERY" : "PHOTOS",
    inquiryTitle: labelFor(c, "contact"),
    inquiryIntro: recipe.ask || recipe.guide,
  };
  const action = title === "IT 스타트업" ? "도입 전 알아보기" : labelFor(c, first) + " 보기";
  c.actions = [
    { target: first, label: action },
    { target: "contact", label: labelFor(c, "contact") },
  ];
  return {
    slug: "industry-" + recipe.art,
    category: specialty,
    hero: model ? model.hero : artSource(c.coverArt!),
    tone: "#393d42",
    audience: "매장·비즈니스",
    purpose: recipe.examples,
    summary: recipe.headline,
    detail: recipe.guide,
    content: c,
    imageSources,
  };
}

export function guideIndustry(choice: TemplateSelection) {
  return choice.kind === "industry"
    ? choice.title
    : choice.kind === "example"
      ? exampleIndustries[choice.slug]
      : undefined;
}
