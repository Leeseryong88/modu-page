import { matchRecipe, setRecommendedOrder } from "./site-recipes";
import { EXAMPLES, type BusinessExample } from "./examples";
import { applyStudioDesign, navigationFor, studioDesigns } from "./site-structure";
import { personalize, type Identity } from "./personalize";
import { EMPTY_CONTENT, INDUSTRIES, type SiteContent } from "./schema";
import { businessCopy, isBusiness } from "./business-copy";
import { showcaseExample } from "./showcase-catalog";
import { experienceFor } from "./experience";
import { applyPreferences } from "./start-brief";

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
  // A personalised site inherits presentation only. Starting from a blank model
  // prevents new example fields (including sharing images or blocks) leaking in.
  const base = guided && identity ? {
    ...EMPTY_CONTENT, color: source.color, layout: { ...source.layout }, gallery: source.gallery,
  } : source;
  const c = identity ? personalize(base, identity) : { ...source };
  const recipe = guided && identity ? matchRecipe(identity.specialty) : undefined;
  // The selected design alone doesn't tell us what this person does.
  if (identity)
    c.industry =
      INDUSTRIES.find((x) => x === identity.specialty) ??
      recipe?.industry ??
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
      c.featureGallery = false;
      c.textCover = true;
      if (recipe) c.coverArt = recipe.art;
      c.tagline = identity.tagline || recipe?.headline || "";
      c.about = recipe?.guide ?? "";
      if (c.about === c.tagline) c.about = "";
      // Do not turn a template's placeholder projects or biographies into user content.
      c.headings = {
        aboutTitle: identity.specialty || copy.about,
        projectsTitle: copy.projects,
        servicesTitle: copy.servicesTitle,
        contactTitle: copy.contactTitle,
        contactIntro: copy.contactIntro,
        aboutKicker: "", projectsKicker: "", servicesKicker: "", contactKicker: "", inquiryKicker: "",
      };
      if (recipe) setRecommendedOrder(c, identity.specialty, recipe);
      c.actions = [{ label: c.navigation?.names.contact || "문의하기", target: "contact" }];
      if (c.about) c.actions.push({ label: c.navigation?.names.about || "소개 보기", target: "about" });
      applyPreferences(c, identity.preferences);
    }
    if (!c.actions?.length)
      c.actions = [
        { label: "사진 보기", target: "projects" },
        { label: "문의하기", target: "contact" },
      ];
  }
  return c;
}
