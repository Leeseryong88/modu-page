import { imageSize } from "image-size";
import { ORIGINAL_BYTES, ORIGINAL_PIXELS, PHOTO_EDGE, PHOTO_LIMIT_MB, UPLOAD_BYTES } from "./photo-limits";

const unsupported = "JPG, PNG, WebP, HEIC 또는 HEIF 사진을 선택해 주세요.";
const unreadable = "사진을 읽지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.";
const tooLarge = "6,400만 화소 이하의 사진을 선택해 주세요.";
type Progress = (stage: string) => void;

function validateDimensions(width: number, height: number) {
  if (!(width > 0 && height > 0)) throw new Error(unreadable);
  if (width * height > ORIGINAL_PIXELS) throw new Error(tooLarge);
}

export async function inspectPhoto(file: File) {
  if (!file.size) throw new Error("내용이 없는 파일이에요.");
  if (file.size > ORIGINAL_BYTES) throw new Error(`사진 한 장당 ${PHOTO_LIMIT_MB}MB까지 올릴 수 있어요.`);
  // iOS and drag-and-drop sometimes supply a blank or inaccurate MIME type.
  // Read dimensions before allocating a decoded bitmap. Container metadata
  // may follow the image data in HEIF files.
  const header = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const brand = String.fromCharCode(...header.subarray(8, 12));
  const heic = String.fromCharCode(...header.subarray(4, 8)) === "ftyp"
    && ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand);
  if (!heic && !(header[0] === 0xff && header[1] === 0xd8)
    && !(header[0] === 0x89 && header[1] === 0x50)
    && String.fromCharCode(...header.subarray(0, 4)) !== "RIFF") throw new Error(unsupported);

  let info: ReturnType<typeof imageSize>;
  try {
    try { info = imageSize(header); }
    catch (e) {
      if (file.size <= header.length) throw e;
      info = imageSize(new Uint8Array(await file.arrayBuffer()));
    }
  } catch { throw new Error(unreadable); }
  if (!heic && !["jpg","png","webp"].includes(info.type ?? "")) throw new Error(unsupported);
  // iPhone photos can store small tiles, a full-size grid and a thumbnail.
  const biggest = (info.images ?? []).reduce<{width:number;height:number}>(
    (best, item) => item.width * item.height > best.width * best.height ? item : best, info);
  validateDimensions(biggest.width, biggest.height);
  return { heic, width: biggest.width, height: biggest.height, orientation: info.orientation ?? 1 };
}

export function photoSize(width: number, height: number, edge = PHOTO_EDGE) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function decodePhoto(file: File, report: Progress) {
  const { heic, width, height, orientation } = await inspectPhoto(file);
  report(heic ? "HEIC 변환 중" : "사진 읽는 중");
  const options: ImageBitmapOptions = { imageOrientation: "from-image" };
  // Let the native decoder downsample large, unrotated inputs when possible.
  // HEIF container dimensions can differ from the primary image after rotation.
  if (!heic && orientation === 1 && Math.max(width,height) > PHOTO_EDGE) {
    if (width >= height) options.resizeWidth = PHOTO_EDGE;
    else options.resizeHeight = PHOTO_EDGE;
    options.resizeQuality = "high";
  }
  try {
    return await createImageBitmap(file, options);
  } catch {
    if (!heic) {
      try { return await createImageBitmap(file); }
      catch { throw new Error(unreadable); }
    }
  }
  // Native decoding first (notably on iOS). Only load the WASM decoder and
  // its worker when needed. Decode to pixels, without an intermediate JPEG.
  try {
    const { heicTo } = await import("heic-to/next");
    return await heicTo({ blob: file, type: "bitmap" });
  } catch {
    throw new Error("HEIC 사진을 변환하지 못했어요. 다시 시도하거나 JPG로 내보낸 사진을 선택해 주세요.");
  }
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve,reject) => canvas.toBlob(
    blob => blob?.size ? resolve(blob) : reject(new Error("사진을 변환하지 못했어요. 다시 시도해 주세요.")),
    type, quality,
  ));
}

// Keep large originals and HEIF conversions sequential on small devices.
// Reading the headers first avoids decoding several compressed camera shots
// at once merely because their file sizes happen to be small.
export async function canPrepareTogether(files: File[]) {
  if (files.length < 2 || files.length > 3 || files.some(file => file.size > 1_000_000)) return false;
  try {
    const headers = await Promise.all(files.map(inspectPhoto));
    return headers.every(h => !h.heic && h.width * h.height <= 2_500_000)
      && headers.reduce((sum, h) => sum + h.width * h.height, 0) <= 6_000_000;
  } catch {
    // Let the sequential path give a separate error for each failed photo.
    return false;
  }
}

export async function prepareImage(file: File, report: Progress = () => {}) {
  return (await prepareImageDetails(file, report)).blob;
}

export async function prepareImageDetails(file: File, report: Progress = () => {}) {
  const bitmap = await decodePhoto(file, report);
  const canvas = document.createElement("canvas");
  try {
    validateDimensions(bitmap.width,bitmap.height);
    report("화질 최적화 중");
    let edge = Math.min(PHOTO_EDGE, Math.max(bitmap.width, bitmap.height));
    let type = "image/webp";
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("사진을 처리할 메모리가 부족해요. 다른 앱을 닫은 후 다시 시도해 주세요.");
    for (;;) {
      const size = photoSize(bitmap.width, bitmap.height, edge);
      canvas.width = size.width;
      canvas.height = size.height;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      // Every attempt uses the decoded original, never a previous lossy result.
      ctx.drawImage(bitmap, 0, 0, size.width, size.height);
      for (const quality of [0.94, 0.9, 0.86, 0.82]) {
        let blob = await encode(canvas, type, quality);
        // Some browsers return PNG for an unsupported WebP encoder. Preserve
        // transparency for PNG/WebP; use JPEG for opaque camera photos.
        if (blob.type === "image/png" && type === "image/webp") {
          const cameraPhoto = /^(image\/(jpeg|hei[cf]))$/i.test(file.type) || /\.(jpe?g|hei[cf])$/i.test(file.name);
          type = cameraPhoto ? "image/jpeg" : "image/png";
          if (cameraPhoto && blob.size > UPLOAD_BYTES) blob = await encode(canvas, type, quality);
        }
        if (blob.size <= UPLOAD_BYTES) return { blob, ...size };
        if (blob.type === "image/png") break;
      }
      if (edge <= 960) throw new Error("사진 최적화에 실패했어요. 다른 사진을 선택해 주세요.");
      edge = Math.max(960, Math.floor(edge * 0.85));
    }
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 1;
  }
}
