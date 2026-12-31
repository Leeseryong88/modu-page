import type { PublicSite, SiteContent, SiteRecord } from "./schema";
import { defaultCrop } from "./image-layout";
import { inPeriod } from "./subscription";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
export const CARD_RATIO = CARD_WIDTH / CARD_HEIGHT;
export const SHARE_TITLE_LIMIT = 80;
export const SHARE_DESCRIPTION_LIMIT = 200;

// Use the same resolution rules in the editor, rendered metadata and public JPEG.
export function shareInfo(content: SiteContent) {
  const { sharing, hero, heroPosition } = content;
  const image = sharing?.image ?? hero;
  return {
    title: sharing?.title?.trim() || content.name.trim(),
    description: sharing?.description?.trim() || content.tagline.trim(),
    image: image && {
      ...image,
      crop: image.crop ?? defaultCrop(sharing?.image ? "center" : heroPosition),
    },
  };
}

export function shareImageFile(site: Pick<PublicSite, "publishedAt">) {
  return Date.parse(site.publishedAt) + ".jpg";
}

// Compare the values rendered into the page, including automatic fallbacks.
// Other draft edits and the SNS provider's own cache are independent.
export function sharingPublication(
  site: Pick<SiteRecord, "status" | "slug" | "published" | "draft" | "accessUntil">,
  now?: number,
) {
  if (site.status === "private") return { state: "private" } as const;
  if (site.status !== "published" || !site.published || !site.slug) return { state: "draft" } as const;
  if (!inPeriod(site, now)) return { state: "expired" } as const;

  const draft = shareInfo(site.draft);
  const live = shareInfo(site.published);
  const image = draft.image;
  const publishedImage = live.image;
  const changes: string[] = [];
  if (draft.title !== live.title) changes.push("제목");
  if (draft.description !== live.description) changes.push("설명");
  if (
    image?.id !== publishedImage?.id ||
    image?.crop.x !== publishedImage?.crop.x ||
    image?.crop.y !== publishedImage?.crop.y ||
    image?.crop.zoom !== publishedImage?.crop.zoom ||
    image?.crop.fit !== publishedImage?.crop.fit
  ) changes.push("이미지");
  return { state: changes.length ? "pending" : "live", changes, slug: site.slug, published: site.published } as const;
}
