import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { PHOTO_EDGE, UPLOAD_BYTES } from "@/lib/photo-limits";
import { admin, AppError } from "@/lib/server/firebase";
import { assertOrigin, errorResponse, noStore, requireUser } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 30;
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req); const { uid } = await requireUser(req);
    const id = z.string().uuid().parse(req.headers.get("x-image-id"));
    if (!["image/jpeg", "image/png", "image/webp"].includes(req.headers.get("content-type") || "")) throw new AppError(400, "JPG, PNG, WebP 사진만 등록할 수 있어요.");
    const { db, bucket } = admin(); const docRef = db.doc(`sites/${uid}/media/${id}`);
    const existing = await docRef.get();
    if (existing.exists) throw new AppError(409, "이미 등록한 사진이에요. 다시 선택해주세요.");
    const reader = req.body?.getReader(); if (!reader) throw new AppError(400, "사진 파일이 없어요.");
    let size = 0; const chunks: Uint8Array[] = [];
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > UPLOAD_BYTES) { await reader.cancel(); throw new AppError(413, "최적화한 사진이 전송 한도를 넘었어요. 다시 시도해 주세요."); } chunks.push(value); }
    const input = Buffer.concat(chunks); let processed;
    try {
      const metadata = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
      if (!["jpeg", "png", "webp"].includes(metadata.format || "") || (metadata.pages || 1) > 1) throw new Error();
      const decoder = sharp(input, { limitInputPixels: 40_000_000, failOn: "warning" });
      // For a single, metadata-free WebP frame, validate all pixels and keep the
      // encoded bytes to avoid a second lossy generation. Re-encode all other
      // containers (including extended WebP with EXIF, ICC or other chunks).
      if (metadata.format === "webp" && Math.max(metadata.width,metadata.height) <= PHOTO_EDGE
        && input.readUInt32LE(4) + 8 === input.length
        && ["VP8 ","VP8L"].includes(input.toString("ascii",12,16))
        && 20 + input.readUInt32LE(16) + (input.readUInt32LE(16) % 2) === input.length) {
        await decoder.raw().toBuffer();
        processed = { data: input, info: metadata };
      } else {
        processed = await decoder.rotate().resize({ width: PHOTO_EDGE, height: PHOTO_EDGE, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 90, smartSubsample: true }).toBuffer({ resolveWithObject: true });
      }
    } catch { throw new AppError(400, "올바른 정지 이미지가 아니거나 해상도가 너무 커요. 다른 사진을 선택해주세요."); }
    const image = { id, width: processed.info.width, height: processed.info.height };
    // A server-created object has no Firebase download token. ifGenerationMatch
    // prevents a racing request from overwriting an already referenced photo.
    const path = `users/${uid}/media/${id}`;
    const options = { resumable: false, preconditionOpts: { ifGenerationMatch: 0 }, metadata: { contentType: "image/webp", cacheControl: "private, no-store" } };
    await bucket.file(path).save(processed.data, options);
    if (Math.max(image.width, image.height) > 640) {
      try {
        const thumb = await sharp(processed.data).resize({ width: 640, height: 640, fit: "inside" }).webp({ quality: 80 }).toBuffer();
        await bucket.file(path + "-thumb").save(thumb, options);
      } catch {
        // A missing thumbnail falls back to the full image, including for older uploads.
        console.warn("Media thumbnail unavailable", id);
      }
    }
    await docRef.create({ state: "ready", image, library: true, createdAt: new Date().toISOString() });
    return NextResponse.json(image, { headers: noStore });
  } catch (e) { return errorResponse(e); }
}
