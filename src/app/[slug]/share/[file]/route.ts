import { getPublicSite } from "@/lib/server/sites";
import { admin } from "@/lib/server/firebase";
import { noStore, errorResponse } from "@/lib/server/http";
import { renderShareImage } from "@/lib/server/share-image";
import { shareImageFile, shareInfo } from "@/lib/sharing";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const missing = () => new Response(null, { status: 404, headers: noStore });
  try {
    const { slug, file } = await params;
    if (!/^\d+\.jpg$/.test(file)) return missing();
    // Only the current public snapshot can select an object. No draft cookies,
    // client-supplied owner, storage path, crop or image identifier are accepted.
    const site = await getPublicSite(slug);
    if (!site || shareImageFile(site) !== file) return missing();
    const { image } = shareInfo(site.content);
    if (!image) return missing();
    const [source] = await admin().bucket.file(`users/${site.ownerId}/media/${image.id}`).download();
    const jpeg = await renderShareImage(source, image.crop);
    return new Response(new Uint8Array(jpeg), {
      headers: { ...noStore, "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 404) return missing();
    return errorResponse(error);
  }
}
