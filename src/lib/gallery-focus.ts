import type { SitePart } from "./page-model";
import type { SiteContent } from "./schema";

export type GalleryStyle = NonNullable<SiteContent["featureGalleryStyle"]>;

// The original chef and florist samples have implicit defaults. Do not
// inherit them on empty or legacy extra slides, even on the same page.
export function galleryFocus(view: SiteContent, part: SitePart, available = view.projects.length) {
  const original = part === "projects";
  const flowers = original && view.experience === "florist";
  const implicit = flowers || (original && view.experience === "chef");
  const style = view.featureGalleryStyle ?? (flowers ? "petals" : "course");
  const enabled = view.featureGallery ?? implicit;
  const preferred = view.featureGalleryCount ?? (style === "petals" ? 3 : 5);
  // Keep a legacy one-picture gallery unchanged until its owner opts in.
  const single = !!view.featureGalleryStyle || !!view.featureGalleryCount;
  const count = enabled && (available >= 2 || single) ? Math.min(available, preferred) : 0;
  return { style, enabled, preferred, count };
}

// The default twelve include the original course. A large custom course
// must have all its choices immediately, without swallowing the gallery.
export function galleryWindow(total: number, count: number, more = 0) {
  const initial = count >= 12 ? count + 12 : 12;
  return Math.min(total, initial + more);
}
