import "server-only";
import { inPeriod } from "@/lib/subscription";
import type { Transaction } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import {
  contentSchema,
  imageIds,
  VERSION_LIMIT,
  type SiteContent,
  type SiteRecord,
  type VersionMeta,
} from "@/lib/schema";
import { admin, AppError } from "./firebase";

export type SavedVersion = Pick<SiteRecord, "ownerId" | "sample" | "exampleOrigin" | "guide"> & {
  id: string;
  draft: SiteContent;
};

// Keep a bounded, owner-only history. Never copy public state, analytics,
// a slug or media blobs. The site manifest and the documents move together.
export function archive(
  tx: Transaction,
  uid: string,
  versions: VersionMeta[] | undefined,
  source: SiteRecord,
  reason: VersionMeta["reason"],
  createdAt: string,
) {
  const id = randomUUID();
  const entries = [
    {
      id,
      reason,
      createdAt,
      revision: source.revision,
      name: source.draft.name,
      photos: imageIds(source.draft).length,
    },
    ...(versions ?? []),
  ];
  const records = admin().db.collection(`sites/${uid}/versions`);
  const entry: SavedVersion = {
    id,
    ownerId: uid,
    draft: source.draft,
    ...(source.sample && { sample: source.sample }),
    ...(source.guide && { guide: source.guide }),
    ...(source.exampleOrigin && { exampleOrigin: source.exampleOrigin }),
  };
  tx.set(records.doc(id), entry);
  for (const expired of entries.slice(VERSION_LIMIT)) tx.delete(records.doc(expired.id));
  return entries.slice(0, VERSION_LIMIT);
}

export async function checkpoint(uid: string, revision: number): Promise<SiteRecord> {
  const { db } = admin();
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`sites/${uid}`);
    const site = (await tx.get(ref)).data() as SiteRecord | undefined;
    if (!site || !site.revision) throw new AppError(400, "초안을 먼저 저장해 주세요.");
    if (site.revision !== revision)
      throw new AppError(409, "다른 창에서 수정했어요. 새로고침 후 다시 시도해 주세요.");
    if (site.status === "published" && !inPeriod(site)) site.status = "private";
    if (site.versions?.[0]?.reason === "manual" && site.versions[0].revision === revision) return site;
    const versions = archive(tx, uid, site.versions, site, "manual", new Date().toISOString());
    tx.update(ref, { versions });
    return { ...site, versions };
  });
}

export async function readVersion(uid: string, id: string): Promise<SavedVersion> {
  const { db } = admin();
  const doc = await db.collection(`sites/${uid}/versions`).doc(id).get();
  const value = doc.data() as SavedVersion | undefined;
  if (!value || value.ownerId !== uid || value.id !== id)
    throw new AppError(404, "이전 버전을 찾을 수 없어요.");
  const parsed = contentSchema.safeParse(value.draft);
  if (!parsed.success) throw new AppError(400, "저장한 버전의 내용을 확인할 수 없어 복원하지 않았어요.");
  return { ...value, draft: parsed.data };
}

// Only the history changes. A newer editor save must neither be reverted nor
// receive an obsolete version list from a dashboard that was open before it.
export async function deleteVersion(uid: string, id: string, revision: number): Promise<SiteRecord> {
  const { db } = admin();
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`sites/${uid}`);
    const site = (await tx.get(ref)).data() as SiteRecord | undefined;
    if (!site || site.ownerId !== uid || !site.versions?.some((version) => version.id === id))
      throw new AppError(404, "이전 버전을 찾을 수 없어요. 목록을 새로 확인해 주세요.");
    if (site.revision !== revision)
      throw new AppError(409, "다른 곳에서 홈페이지를 수정했어요. 새로고침 후 다시 시도해 주세요.");
    const versions = site.versions.filter((version) => version.id !== id);
    tx.delete(ref.collection("versions").doc(id));
    tx.update(ref, { versions });
    if (site.status === "published" && !inPeriod(site)) site.status = "private";
    return { ...site, versions };
  });
}
