import type { SiteImage, SiteContent } from "./schema";

export const imageSizes = { thumb: 640, compact: 960, display: 1600 } as const;
export type ImageSize = keyof typeof imageSizes;
export function mediaUrl(uid: string, image: SiteImage, site?: string, size?: ImageSize) {
  const params = new URLSearchParams();
  if (size) params.set("size", size);
  if (site) params.set("site", site);
  return `/api/media/${uid}/${image.id}` + (params.size ? "?" + params : "");
}

// Width descriptors refer to the actual pixel width, also for portrait crops.
export function responsiveSource(uid: string, image: SiteImage, site?: string, includeThumbnail = true) {
  const long = Math.max(image.width, image.height);
  const variants = (Object.keys(imageSizes) as ImageSize[])
    .filter((key) => long > imageSizes[key] && (includeThumbnail || key !== "thumb"))
    .map(
      (key) =>
        `${mediaUrl(uid, image, site, key)} ${Math.max(1, Math.round((image.width * imageSizes[key]) / long))}w`,
    );
  return variants.length
    ? [...variants, mediaUrl(uid, image, site) + " " + image.width + "w"].join(", ")
    : undefined;
}

// Tall phone covers are about 510px high on a 430px display. A landscape
// thumbnail may have only 360px of usable height before object-fit crops it.
// Keep the compact candidate, even for a very wide panorama, to bound cost.
export function coverSource(uid: string, content: SiteContent, site?: string) {
  const { hero, layout } = content;
  if (!hero) return undefined;
  const top = layout?.top;
  const tall =
    top === "cinema" || top === "ocean" || top === "noir" || (top === "motion" && !content.designVersion);
  const thumbHeight = (hero.height * imageSizes.thumb) / Math.max(hero.width, hero.height);
  const includeThumbnail = !tall || hero.crop?.fit === "contain" || thumbHeight >= 510;
  return responsiveSource(uid, hero, site, includeThumbnail);
}

// The HTML preload and the image element must choose the same candidate.
export function coverSizes(content: SiteContent) {
  const top = content.layout?.top;
  if (top === "studio" || top === "bloom") return "(min-width: 761px) 46vw, 100vw";
  if (top === "archive") return "(min-width: 761px) 65vw, 100vw";
  return "100vw";
}
