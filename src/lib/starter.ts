import { matchRecipe, setRecommendedOrder } from "./site-recipes";
import { EXAMPLES, type BusinessExample } from "./examples";
import { applyStudioDesign, navigationFor, studioDesigns } from "./site-structure";
import { personalize, type Identity } from "./personalize";
import { INDUSTRIES, type SiteContent } from "./schema";
import { businessCopy, isBusiness } from "./business-copy";
import { showcaseExample } from "./showcase-catalog";
import { experienceFor } from "./experience";

const sources = ["chef", "diver", "director", "trainer", "cafe", "florist", "photographer", "interior"];
export const starters = studioDesigns.map((design, i) => {
  const example = EXAMPLES.find((e) => e.slug === sources[i])!;
  const content = prepareContent(applyStudioDesign(example.content, design), undefined, true);
  return { design, example: showcaseExample({ ...example, content }) };
});

// Used by the picker and the server. No example contact destination, actual
// location, sign-up URL or business hours should become the owner's by default.
export function startContent(example: BusinessExample, identity?: Identity, guided = false): SiteContent {
  const selected = guided && starters.find((s) => s.example.slug === example.slug);
  if (selected && !identity) return structuredClone(selected.example.content);
  const source = selected ? selected.example.content : example.content;
  return prepareContent(source, identity, guided);
}

function prepareContent(source: SiteContent, identity: Identity | undefined, guided: boolean): SiteContent {
  const c = identity ? personalize(source, identity) : { ...source };
  // The selected design alone doesn't tell us what this person does.
  if (identity)
    c.industry =
      INDUSTRIES.find((x) => x === identity.specialty) ??
      (guided ? matchRecipe(identity.specialty)?.industry : undefined) ??
      "기타";
  if (c.highlights && c.region) c.highlights = c.highlights.filter((item) => !c.region.includes(item.value));
  c.phone = "";
  c.kakao = "";
  c.address = "";
  c.region = "";
  c.hours = "";
  c.links = [];
  const nav = navigationFor(c);
  const business = isBusiness(c.industry);
  const copy = businessCopy(c.industry);
  const names = business
    ? { services: copy.services, projects: c.industry === "카페" ? "매장 사진" : copy.projects, ...nav.names }
    : nav.names;
  c.navigation = { ...nav, names, mode: "scroll" };
  if (c.schedule) c.schedule = c.schedule.map((entry) => ({ ...entry, place: "", url: "" }));
  if (c.actions) c.actions = c.actions.filter((a) => a.target !== "external");
  if (guided) {
    c.illustrate = !identity;
    // Shop demos have three gallery photos. Reusing them all for the menu
    // would show the same three pictures twice in a row.
    if (business) c.services = c.services.map((s) => (s.image === undefined ? { ...s, image: null } : s));
    if (identity) {
      const profile = experienceFor(identity.specialty);
      if (profile) c.experience = profile;
      else delete c.experience;
      // Owner-selected photos have no ordering or captions yet. Never
      // treat a generic upload as menu courses or product variants.
      if (profile === "chef" || profile === "florist") c.featureGallery = false;
      c.projects = source.projects.slice(0, 3).map((item, i) => ({
        id: item.id,
        image: item.image,
        title: (business ? "사진 " : "작업 ") + String(i + 1).padStart(2, "0"),
        meta: "",
        description: "",
      }));
      c.about = identity.tagline;
      c.headings = business
        ? { aboutTitle: copy.about }
        : { ...c.headings, aboutTitle: identity.specialty || copy.about, projectsTitle: "작업 모음" };
      setRecommendedOrder(c, identity.specialty);
      c.actions = [
        { label: business ? "사진 보기" : "작업 보기", target: "projects" },
        { label: "문의하기", target: "contact" },
      ];
    }
    if (!c.actions?.length)
      c.actions = [
        { label: "사진 보기", target: "projects" },
        { label: "문의하기", target: "contact" },
      ];
  }
  return c;
}
