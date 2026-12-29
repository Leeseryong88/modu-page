import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { startWithPhotos, START_PHOTO_LIMIT } from "@/lib/photo-plan";
import { designExample, startContent } from "@/lib/starter";
import { type Identity } from "@/lib/personalize";
import { incompleteOffer } from "@/lib/start-brief";
import { EXAMPLES } from "@/lib/examples";
import { contentSchema, imageSchema, EMPTY_CONTENT, imageIds, type SiteImage } from "@/lib/schema";
import { admin, AppError } from "./firebase";
import { storeWebp } from "./webp";
import { guideIndustry, resolveTemplate, type TemplateSelection } from "@/lib/template-catalog";
import { commitSite, getSite, saveSite } from "./sites";

export async function startSite(
  uid: string,
  exampleSlug: string | null,
  revision: number,
  replaceDraft = false,
  identity?: Identity,
  guided = false,
  photos: string[] = [],
  template?: TemplateSelection,
) {
  // A completed interview must never fall back to copying sample media
  // or creating a blank draft if a stale client loses the chosen design.
  if (identity?.preferences?.template && (!guided || !exampleSlug))
    throw new AppError(400, "업종과 디자인을 다시 확인해 주세요.");
  const example = template
    ? resolveTemplate(template)
    : exampleSlug === null
      ? null
      : guided
        ? designExample(exampleSlug)
        : EXAMPLES.find((item) => item.slug === exampleSlug);
  if (example === undefined)
    throw new AppError(400, "선택한 예시를 찾지 못했어요. 다른 예시를 선택해주세요.");
  // A guided start has no side effects before saveSite, whose transaction
  // checks the revision. Check earlier only when copying demo media, so a
  // stale tab cannot start writing files for an already replaced draft.
  if (example && !(guided && identity)) {
    const current = await getSite(uid);
    if (revision !== current.revision)
      throw new AppError(409, "다른 창에서 내용이 변경됐어요. 새로고침 후 다시 선택해주세요.");
  }
  if (revision > 0 && !replaceDraft)
    throw new AppError(409, "작성한 초안이 있어요. 초안을 바꿀지 먼저 확인해주세요.");
  if (identity && incompleteOffer(identity))
    throw new AppError(400, "가격이나 설명을 입력한 항목의 이름도 적어 주세요.");
  const content = contentSchema.parse(
    template ? example!.content : example ? startContent(example, identity, guided) : EMPTY_CONTENT,
  );
  if (photos.length) {
    if (
      !example ||
      !guided ||
      !identity ||
      photos.length > START_PHOTO_LIMIT ||
      new Set(photos).size !== photos.length ||
      photos.some((id) => !imageSchema.shape.id.safeParse(id).success)
    )
      throw new AppError(400, "내 사진으로 시작할 내용을 확인해 주세요.");
    const { db } = admin();
    const docs = await db.getAll(...photos.map((id) => db.doc(`sites/${uid}/media/${id}`)));
    const stored = new Map(docs.map((doc) => [doc.id, doc.data()]));
    const own = photos.map((id) => {
      const record = stored.get(id);
      const parsed = imageSchema.safeParse(record?.image);
      if (
        !parsed.success ||
        parsed.data.id !== id ||
        record?.state !== "ready" ||
        record.library !== true ||
        record.example === true
      )
        throw new AppError(400, "사진 등록을 확인할 수 없어요. 내 보관함의 사진으로 다시 시도해 주세요.");
      return parsed.data;
    });
    const custom = contentSchema.parse(startWithPhotos(content, own, identity.preferences));
    return saveSite(uid, custom, revision, undefined, undefined, null);
  }
  if (guided && identity && example) {
    // The built-in artwork is public decoration, not a copy of an example photo.
    return saveSite(uid, content, revision, undefined, undefined, null);
  }
  if (example) {
    const { db } = admin();
    const images = new Map<string, SiteImage>();
    const queue = imageIds(content);
    // Bound simultaneous image derivatives and uploads on larger example sets.
    async function copyOne(oldId: string) {
      if (!example) return;
      // Sources come exclusively from the built-in example catalog, never a request URL.
      const source = example.imageSources[oldId];
      if (!source?.startsWith("/images/") || source.includes(".."))
        throw new AppError(500, "예시 사진을 준비하지 못했어요. 잠시 후 다시 시도해주세요.");
      const data = await readFile(path.join(process.cwd(), "public", source));
      const metadata = await sharp(data).metadata();
      if (!metadata.width || !metadata.height) throw new AppError(500, "예시 사진을 확인하지 못했어요.");
      const image = { id: crypto.randomUUID(), width: metadata.width, height: metadata.height };
      const ref = db.doc(`sites/${uid}/media/${image.id}`);
      // Keep partially copied media discoverable by the existing orphan cleanup job.
      await ref.create({ state: "pending", example: true, image, createdAt: new Date().toISOString() });
      await storeWebp(uid, image, data);
      await ref.update({ state: "ready" });
      images.set(oldId, image);
    }
    await Promise.all(
      Array.from({ length: Math.min(4, queue.length) }, async () => {
        let id: string | undefined;
        while ((id = queue.shift())) await copyOne(id);
      }),
    );
    const copied = (image: SiteImage | null) =>
      image
        ? {
            ...images.get(image.id)!,
            ...(image.crop && { crop: image.crop }),
          }
        : null;
    if (content.sharing?.image) content.sharing.image = copied(content.sharing.image);
    content.hero = copied(content.hero);
    content.logo = copied(content.logo);
    // Schedule management can update one live entry by ID. A second copy
    // of a template must never be mistaken for the existing live calendar.
    if (template && content.schedule)
      content.schedule = content.schedule.map((entry) => ({ ...entry, id: crypto.randomUUID() }));
    const projectIds = new Map(content.projects.map((item) => [item.id, crypto.randomUUID()]));
    content.projects = content.projects.map((item) => ({
      ...item,
      id: projectIds.get(item.id)!,
      ...(item.beforeId && { beforeId: projectIds.get(item.beforeId) }),
      image: copied(item.image),
    }));
    content.services = content.services.map((item) => ({
      ...item,
      id: crypto.randomUUID(),
      ...(item.image && { image: copied(item.image) }),
    }));
    if (content.sectionPhotos)
      content.sectionPhotos = Object.fromEntries(
        Object.entries(content.sectionPhotos).map(([key, value]) => [key, copied(value ?? null)]),
      );
  }
  // The revision is checked again inside the save transaction. Published content stays intact.
  if (template && example) {
    return commitSite(uid, content, revision, {
      template: { slug: example.slug, industry: guideIndustry(template) },
    });
  }
  return saveSite(uid, content, revision, undefined, undefined, exampleSlug, !!identity);
}
