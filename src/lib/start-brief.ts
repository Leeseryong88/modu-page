import { firstEvent, identitySchema, type Identity, type StartPreferences } from "./personalize";
import { matchRecipe } from "./site-recipes";
import type { SiteContent } from "./schema";
import { labelFor, sectionsFor } from "./page-model";

// Explicit boundaries only. Ambiguous prose stays editable and is never sent
// to a provider. All three strings remain visible for owner review.
export function parseStartBrief(raw: string): Identity | null {
  const text = raw.trim();
  if (!text || text.length > 220) return null;
  const fields = text.split(/\s*[|｜]\s*/u);
  let parts: string[] | undefined;
  if (fields.length === 2 || fields.length === 3) parts = fields;
  else if (fields.length === 1) {
    const quoted = /^["“‘']([^"”’']+)["”’'](?:이라는|라는)?\s*([^,.，。\n]+?)(?:입니다|이에요|예요)?(?:[,.，。\n]\s*(.*))?$/u.exec(text);
    const labeled = /^(?:상호|이름)\s*[:：]\s*(.+?)\s*[,，/]\s*업종\s*[:：]\s*(.+?)(?:\s*[,，/]\s*소개\s*[:：]\s*(.+))?$/u.exec(text);
    const match = quoted ?? labeled;
    if (match) parts = [match[1], match[2], match[3] ?? ""];
  }
  if (!parts || !parts[1]?.trim()) return null;
  const parsed = identitySchema.safeParse({ name: parts[0], specialty: parts[1], tagline: parts[2] ?? "" });
  return parsed.success ? parsed.data : null;
}

export const moods = {
  auto: { title: "업종 추천" },
  calm: { title: "간결한", design: "archive", typography: "sans", color: "navy" },
  warm: { title: "포근한", design: "bloom", typography: "serif", color: "green" },
  bold: { title: "활기찬", design: "motion", typography: "sans", color: "terracotta" },
  classic: { title: "차분한", design: "noir", typography: "serif", color: "brown" },
} as const;

export function recipeFor(identity: Identity) {
  const template = identity.preferences?.template;
  return template === "직접 입력" ? undefined : matchRecipe(template ?? identity.specialty);
}

export function recommendedDesign(identity: Identity) {
  const mood = identity.preferences?.mood;
  return mood && mood !== "auto" ? moods[mood].design : recipeFor(identity)?.design;
}

export function incompleteOffer(identity: Identity) {
  return identity.preferences?.offers?.some((item) =>
    !item.title.trim() && (item.meta.trim() || item.description.trim()));
}

// Only include services that were actually entered. A price without a name
// is kept in the unfinished form and must be corrected before submission.
export function applyPreferences(c: SiteContent, prefs?: StartPreferences) {
  if (!prefs) return;
  const mood = prefs.mood;
  if (mood && mood !== "auto") {
    c.typography = moods[mood].typography;
    c.color = moods[mood].color;
  }
  c.address = prefs.address?.trim() ?? "";
  c.hours = prefs.hours?.trim() ?? "";
  c.services = (prefs.offers ?? []).filter((item) => item.title.trim()).map((item) => ({
    id: item.id, title: item.title.trim(), meta: item.meta.trim(), description: item.description.trim(), image: null,
  }));
  const nav = c.navigation;
  if (!nav) return;
  if (prefs.template) {
    c.phone = prefs.phone?.trim() ?? "";
    if (prefs.about?.trim()) c.about = prefs.about.trim();
    const event = firstEvent(prefs.event);
    c.schedule = event?.success ? [event.data] : [];
    // Re-evaluate AFTER placing the photos too. A visual portfolio should
    // lead with work, an event with its date, and a menu with the dishes.
    const visible = sectionsFor(c, false);
    const choice = prefs.priority;
    const explicit = choice && choice !== "auto" && visible.includes(choice) ? choice : undefined;
    if (explicit && explicit !== "contact")
      nav.order = [explicit, ...nav.order.filter((id) => id !== explicit)];
    const first = explicit && explicit !== "contact" ? explicit : visible.find((id) => id !== "contact");
    const contact = { target: "contact" as const, label: nav.names.contact || "문의하기" };
    const action = first && { target: first, label: labelFor(c, first) };
    c.actions = !action ? [contact] : explicit === "contact" ? [contact, action] : [action, contact];
    return;
  }
  const priority = prefs.priority ?? "auto";
  const target = priority === "auto" ? (c.services.length ? "services" : undefined) : priority;
  if (!target || target === "schedule" || (target === "about" && !c.about) || (target === "services" && !c.services.length)
    || (target === "projects" && !c.projects.length)) return;
  if (target !== "contact") nav.order = [target, ...nav.order.filter((key) => key !== target)];
  const contact = { target: "contact" as const, label: nav.names.contact || "문의하기" };
  const secondary = target === "contact" ? (c.services.length ? "services" : "about") : target;
  const action = {
    target: secondary,
    label: nav.names[secondary] || { projects: "사진 보기", services: "서비스 보기", about: "소개 보기" }[secondary],
  };
  c.actions = target === "contact"
    ? (secondary === "about" && !c.about ? [contact] : [contact, action])
    : [action, contact];
}
