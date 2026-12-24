import "server-only";
import sharp from "sharp";
import type { ImageCrop } from "@/lib/schema";
import { CARD_WIDTH, CARD_HEIGHT } from "@/lib/sharing";

// Match object-position and transform-origin in the editor. Extract first to
// avoid creating a huge intermediate raster for very tall or wide uploads.
export async function renderShareImage(data: Buffer, crop: ImageCrop) {
  const source = sharp(data);
  const { width, height } = await source.metadata();
  const fit = crop.fit === "contain" ? Math.min : Math.max;
  const scale = fit(CARD_WIDTH / width, CARD_HEIGHT / height) * crop.zoom;
  function bounds(input: number, output: number, position: number) {
    const amount = position / 100;
    const length = Math.max(1, Math.min(input, Math.round(output / scale)));
    const size = Math.max(1, Math.min(output, Math.round(input * scale)));
    const offset = Math.round((input - length) * amount);
    const start = Math.round((output - size) * amount);
    return { length, size, offset, start, end: output - size - start };
  }
  const x = bounds(width, CARD_WIDTH, crop.x);
  const y = bounds(height, CARD_HEIGHT, crop.y);
  const background = "#f3f4f6";
  return source.flatten({ background })
    .extract({ left: x.offset, top: y.offset, width: x.length, height: y.length })
    .resize(x.size, y.size, { fit: "fill" })
    .extend({ left: x.start, top: y.start, right: x.end, bottom: y.end, background })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}
