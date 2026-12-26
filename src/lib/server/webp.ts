import "server-only";
import sharp from "sharp";
import { imageSizes, type ImageSize } from "@/lib/media";
import type { SiteImage } from "@/lib/schema";
import { admin } from "./firebase";

export function imageDerivative(input: Buffer, key: ImageSize, avif = false) {
  const size = imageSizes[key];
  const photo = sharp(input).resize({ width: size, height: size, fit: "inside", withoutEnlargement: true });
  return avif
    ? photo.avif({ quality: key === "thumb" ? 60 : 50, effort: 2 }).toBuffer()
    : photo.webp({ quality: key === "display" ? 84 : 80 }).toBuffer();
}

// Write-once derivatives use the original photo's access path. Older photos
// remain readable even if a derivative wasn't created when they were added.
export async function storeWebp(uid: string, image: SiteImage, data: Buffer) {
  const { bucket } = admin();
  const path = `users/${uid}/media/${image.id}`;
  const options = {
    resumable: false,
    preconditionOpts: { ifGenerationMatch: 0 },
    metadata: { contentType: "image/webp", cacheControl: "private, no-store" },
  };
  await bucket.file(path).save(data, options);
  for (const key of Object.keys(imageSizes) as ImageSize[]) {
    if (Math.max(image.width, image.height) <= imageSizes[key]) break;
    try {
      const output = await imageDerivative(data, key);
      await bucket.file(path + "-" + key).save(output, options);
      // A compact AVIF keeps mobile covers crisp on high-density screens.
      if (key === "compact") {
        const compact = await imageDerivative(data, key, true);
        await bucket.file(path + "-compact-avif").save(compact, {
          ...options,
          metadata: { ...options.metadata, contentType: "image/avif" },
        });
      }
    } catch {
      console.warn("Media variant unavailable", key, image.id);
    }
  }
}
