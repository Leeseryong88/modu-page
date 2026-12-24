import type { PublicSite, SiteContent } from "./schema";
import { defaultCrop } from "./image-layout";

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
