// The browser accepts originals. The HTTP endpoint receives only a bounded rendition.
export const PHOTO_LIMIT_MB = 30;
export const ORIGINAL_BYTES = PHOTO_LIMIT_MB * 1024 * 1024;
export const ORIGINAL_PIXELS = 64_000_000;
export const UPLOAD_BYTES = 4_000_000;
export const PHOTO_EDGE = 3200;
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";
