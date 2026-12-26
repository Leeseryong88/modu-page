import type { SiteContent, SiteImage } from "./schema";

export function suggestedGallery(photos: SiteImage[], current: SiteContent["gallery"]) {
  if (!photos.length) return current;
  const portrait = photos.some((p) => p.height > p.width);
  if (photos.length === 1) return portrait ? "masonry" : "feature";
  if (portrait && (photos.some((p) => p.width > p.height) || photos.length >= 3)) return "masonry";
  if (photos.length === 2 || photos.length >= 10) return "tiles";
  if (photos.length >= 5 && current === "feature") return "journal";
  return current;
}
