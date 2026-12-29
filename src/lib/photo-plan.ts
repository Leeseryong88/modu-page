import { appendPhotos } from "./site-structure";
import { photoCount } from "./section-edit";
import { MAX_PHOTOS, sectionsFor, labelFor } from "./page-model";
import { isBusiness } from "./business-copy";
import { suggestedGallery } from "./photo-layout";
import { applyPreferences } from "./start-brief";
import type { StartPreferences } from "./personalize";
import type { SiteContent, SiteImage } from "./schema";

export const START_PHOTO_LIMIT = 12;
export type Placement = { image: SiteImage; label: string };
export type Arrangement = { content: SiteContent; placements: Placement[]; unused: number };

// Prefer a landscape cover and a portrait introduction. Never classify what
// is in a photo or infer a product or person from its file name.
function take(list: SiteImage[], test: (photo: SiteImage) => boolean) {
  if (!list.length) return undefined;
  return list.splice(Math.max(0, list.findIndex(test)), 1)[0];
}
export function recommendedCover<T extends SiteImage>(photos: T[]) {
  return photos.find((i) => i.width / i.height >= 1.25) ?? photos[0];
}

export function startWithPhotos(content: SiteContent, photos: SiteImage[], preferences?: StartPreferences): SiteContent {
  if (!photos.length) return content;
  const [hero, ...others] = photos;
  const services = new Map<string, SiteImage>();
  const explicitGallery = new Set<SiteImage>();
  let about: SiteImage | undefined;
  const rest = others.filter((photo, index) => {
    const target = preferences?.template && preferences.photoTargets?.[index + 1];
    if (!target || target === "auto") return true;
    if (target === "about" && content.about && !about) {
      about = photo;
      return false;
    }
    if (!services.has(target) && content.services.some(item => item.id === target)) {
      services.set(target, photo);
      return false;
    }
    // An item was removed, or more than one photo was assigned to the
    // same place. Keep every unmatched selection in the gallery.
    explicitGallery.add(photo);
    return true;
  });
  const galleryFirst = preferences?.template && (preferences.priority === "projects" || content.navigation?.order[0] === "projects");
  if (!about && content.about && !(galleryFirst && rest.length === 1)) {
    const auto = rest.filter(image => !explicitGallery.has(image));
    if (rest.length >= 2 || (auto.length === 1 && auto[0].height > auto[0].width)) {
      about = take(auto, (i) => i.height > i.width);
      if (about) rest.splice(rest.indexOf(about), 1);
    }
  }
  const gallery = rest.map((image, i) => ({
    id: image.id,
    image,
    title: preferences?.captions?.[photos.indexOf(image)]?.trim() ||
      (isBusiness(content.industry) ? "사진 " : "작업 ") + String(i + 1).padStart(2, "0"),
    description: "",
  }));
  const style = suggestedGallery(rest, content.gallery);
  const next: SiteContent = {
    ...content,
    hero,
    logo: null,
    heroPosition: "center",
    illustrate: false,
    sectionPhotos: about ? { about } : {},
    projects: gallery,
    ...(style && { gallery: style }),
    textCover: false,
    services: [],
    sharing: {},
    actions: [],
  };
  // The optional decorative art stays available if the owner removes the photo.
  // ProfileCover always gives a real photo precedence.
  const first = gallery.length ? "projects" : next.about ? "about" : null;
  if (first)
    next.actions!.push({
      target: first,
      label: next.navigation?.names[first] ||
        (first === "about" ? "소개 보기" : isBusiness(next.industry) ? "사진 보기" : "작업 보기"),
    });
  next.actions!.push({ target: "contact", label: next.navigation?.names.contact || "문의하기" });
  applyPreferences(next, preferences);
  for (const item of next.services) {
    const photo = services.get(item.id);
    if (photo) item.image = photo;
  }
  return next;
}

// A plan is a detached draft until the owner confirms it. Images already used
// by an owner retain their placements unless replacement is explicitly chosen.
export function planPhotos(
  content: SiteContent,
  selection: SiteImage[],
  options: {
    replace: boolean;
    samples: string[];
    useServices: boolean;
  },
): Arrangement {
  const available = Array.from(new Map(selection.map((i) => [i.id, i])).values());
  const n = available.length;
  const next = structuredClone(content);
  const visible = sectionsFor(next, false);
  const canUse = (old?: SiteImage | null) => !old || options.samples.includes(old.id) || options.replace;
  const placements: Placement[] = [];
  const assign = (img: SiteImage, label: string) => {
    placements.push({ image: img, label });
    return img;
  };
  if (available.length && canUse(next.hero)) {
    next.hero = assign(take(available, (i) => i.width / i.height >= 1.25)!, "대표 사진");
    next.heroPosition = "center";
    next.textCover = false;
  }
  if (
    available.length &&
    visible.includes("about") &&
    next.aboutLayout !== "text" &&
    canUse(next.sectionPhotos?.about)
  ) {
    const img = take(available, (i) => i.height > i.width)!;
    next.sectionPhotos = { ...next.sectionPhotos, about: assign(img, labelFor(next, "about") + " 사진") };
  }
  const gallery = !next.navigation?.hidden.includes("projects");
  if (options.useServices && visible.includes("services")) {
    let keepForGallery = gallery && available.length > 1 ? Math.max(1, Math.floor(available.length / 2)) : 0;
    if (next.projects.length >= MAX_PHOTOS) keepForGallery = 0;
    for (const item of next.services) {
      if (available.length <= keepForGallery) break;
      if (!item.title.trim() || !canUse(item.image)) continue;
      item.image = assign(
        take(available, (i) => i.width / i.height >= 0.8 && i.width / i.height <= 1.5)!,
        item.title,
      );
    }
  }
  if (gallery) {
    const label = labelFor(next, "projects");
    const taken = new Set(next.projects.map((p) => p.image?.id));
    const forGallery = available.filter((i) => !taken.has(i.id));
    for (const [index, item] of next.projects.entries()) {
      if (!forGallery.length) break;
      if (!item.image || options.samples.includes(item.image.id)) {
        item.image = assign(forGallery.shift()!, label + " " + (index + 1));
      }
    }
    const additions = forGallery.slice(0, Math.max(0, MAX_PHOTOS - photoCount(next)));
    for (const [i, img] of additions.entries()) assign(img, label + " " + (next.projects.length + i + 1));
    next.projects = appendPhotos(next, additions).projects;
  }
  return { content: next, placements, unused: n - placements.length };
}
