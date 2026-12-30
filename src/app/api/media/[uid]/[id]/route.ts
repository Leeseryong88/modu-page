import { isGoogleSignIn } from "@/lib/google-auth";
import { inPeriod } from "@/lib/subscription";
import { NextRequest, NextResponse } from "next/server";
import { placedImages, slugError, type PublicSite, type SiteRecord } from "@/lib/schema";
import { imageSizes, type ImageSize } from "@/lib/media";
import { admin, AppError } from "@/lib/server/firebase";
import { getPublicSite } from "@/lib/server/public-site";
import { errorResponse, noStore } from "@/lib/server/http";

export const runtime = "nodejs";
const missing = () => new AppError(404, "사진을 찾지 못했어요.");

// Coalesce only overlapping reads. A later request always sees a takedown.
const active = new Map<string, Promise<PublicSite | undefined>>();
function readPublic(slug: string) {
  const pending = active.get(slug);
  if (pending) return pending;
  const read = getPublicSite(slug)
    .then((site) => site ?? undefined)
    .finally(() => active.delete(slug));
  active.set(slug, read);
  return read;
}
async function download(path: string) {
  try {
    return (await admin().bucket.file(path).download())[0];
  } catch (e) {
    if (Number((e as { code?: number }).code) === 404) return null;
    throw e;
  }
}
// Originals are immutable. Cache only generated fallbacks for legacy photos,
// never their authorization. Bound memory and share concurrent conversions.
const fallback = new Map<string, Buffer>();
const inflight = new Map<string, Promise<Buffer>>();
let bytes = 0;
async function readPhoto(
  path: string,
  variantPath: string | null,
  cacheKey: string,
  size: ImageSize | undefined,
  avif: boolean,
) {
  const cached = fallback.get(cacheKey);
  if (cacheKey && cached) return cached;
  if (variantPath) {
    const variant = await download(variantPath);
    if (variant) return variant;
  }
  const original = await download(path);
  if (!original) throw missing();
  if (!size) return original;
  // Pre-generated variants and 304 responses don't need the image processor.
  const { imageDerivative } = await import("@/lib/server/webp");
  const resized = await imageDerivative(original, size, avif);
  if (!cacheKey) return resized;
  fallback.set(cacheKey, resized);
  bytes += resized.length;
  while (bytes > 8 * 1024 * 1024 || fallback.size > 80) {
    const oldest = fallback.keys().next().value!;
    bytes -= fallback.get(oldest)!.length;
    fallback.delete(oldest);
  }
  return resized;
}
function load(path: string, size: ImageSize | undefined, avif: boolean, version?: string, fromOriginal = false) {
  const variantPath = size ? path + "-" + size + (avif ? "-avif" : "") : path;
  const cacheKey = version ? variantPath + "@" + version : "";
  const lookup = cacheKey || variantPath;
  const pending = inflight.get(lookup);
  if (pending) return pending;
  const read = readPhoto(path, size && !fromOriginal ? variantPath : null, cacheKey, size, avif)
    .finally(() => inflight.delete(lookup));
  inflight.set(lookup, read);
  return read;
}
export async function GET(req: NextRequest, { params }: { params: Promise<{ uid: string; id: string }> }) {
  try {
    const { uid, id } = await params;
    if (!/^[\w-]{1,128}$/.test(uid) || !/^[\da-f-]{36}$/.test(id)) throw missing();
    const { db, auth } = admin();
    let slug = req.nextUrl.searchParams.get("site");
    if (!slug) {
      const site = (await db.doc("sites/" + uid).get()).data() as SiteRecord | undefined;
      if (site?.status === "published") slug = site.slug;
    }
    const pub = slug && !slugError(slug) ? await readPublic(slug) : undefined;
    const shared = pub?.ownerId === uid && inPeriod(pub) ? placedImages(pub.content).find((image) => image.id === id) : undefined;
    if (!shared) {
      const cookie = req.cookies.get("__session")?.value;
      if (
        !cookie ||
        (await auth.verifySessionCookie(cookie, true).then(
          (u) => u.uid !== uid || !isGoogleSignIn(u.firebase?.sign_in_provider),
          () => true,
        ))
      )
        throw missing();
    }
    const key = req.nextUrl.searchParams.get("size");
    const size = key && Object.hasOwn(imageSizes, key) ? (key as ImageSize) : undefined;
    // storeWebp never creates a thumbnail when the original already fits.
    // For those public photos, skip the missing Storage object and encode
    // once per cold cache. Authorization and revocation are checked above.
    const small = !!(
      shared && pub?.content.designVersion && size === "thumb" &&
      Math.max(shared.width, shared.height) <= imageSizes.thumb
    );
    const avif = (size === "compact" || small) &&
      /(?:^|,)\s*image\/avif(?:\s*,|\s*$)/i.test(req.headers.get("accept") ?? "");
    const format = avif ? (small ? "thumb-avif" : "avif") : (size ?? "full");
    const etag = `"${id}-${format}-${pub ? Date.parse(pub.publishedAt) : 0}"`;
    // No CDN freshness window: even a 304 needs a fresh authorization check.
    const headers = shared
      ? { "Cache-Control": "private, no-cache, must-revalidate", Vary: "Accept", ETag: etag }
      : noStore;
    if (shared && req.headers.get("If-None-Match") === etag)
      return new NextResponse(null, { status: 304, headers });
    const data = await load(`users/${uid}/media/${id}`, size, avif, shared ? pub?.publishedAt : undefined, small);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        ...headers,
        "Content-Type": avif ? "image/avif" : "image/webp",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
