import { isBusiness } from "./business-copy";
import { suggestedGallery } from "./photo-layout";
import { applyPreferences } from "./start-brief";
import type { StartPreferences } from "./personalize";
import type { SiteContent, SiteImage } from "./schema";

export const START_PHOTO_LIMIT = 12;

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
