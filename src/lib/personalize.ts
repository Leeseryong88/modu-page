import { z } from "zod";
import type { SiteContent } from "./schema";
import { newSlugError } from "./domains";

export const identitySchema = z
  .object({
    name: z.string().trim().min(1).max(30),
    specialty: z.string().trim().max(60),
    tagline: z.string().trim().max(80),
  })
  .strict();
export type Identity = z.infer<typeof identitySchema>;

export function personalize(content: SiteContent, identity: Identity): SiteContent {
  // Keep the layout and photography without attributing a sample CV to a real person.
  return {
    ...content,
    ...identity,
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
