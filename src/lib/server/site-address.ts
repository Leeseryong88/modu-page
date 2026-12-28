import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { addressChangeInterval, newSlugError, slugError, type AddressUpdate } from "@/lib/domains";
import type { SiteRecord } from "@/lib/schema";
import { dateK } from "@/lib/subscription";
import { admin, AppError } from "./firebase";
import { isOperator } from "./subscriptions";

const fields = { from: z.string().max(30), slug: z.string().max(30) };
export const addressRequest = z.union([
  z.object({ ...fields, revision: z.number().int().nonnegative() }).strict(),
  z.object({
    ...fields,
    uid: z.string().regex(/^[\w-]{1,128}$/),
    reason: z.string().trim().min(2).max(300),
  }).strict(),
]);

export async function changeAddress(actor: string, input: z.infer<typeof addressRequest>) {
  const operator = isOperator(actor);
  const uid = "uid" in input ? input.uid : actor;
  if ("uid" in input && (!operator || isOperator(uid)))
    throw new AppError(403, "회원의 주소는 관리자만 변경할 수 있어요.");
  const { from, slug } = input;
  const error = newSlugError(slug);
  if (error || slugError(from) || from === slug)
    throw new AppError(400, error || "현재 주소와 다른 이름을 입력해 주세요.");

  const { db } = admin();
  const owner = db.doc("sites/" + uid);
  const oldKey = db.doc("slugs/" + from);
  const newKey = db.doc("slugs/" + slug);
  const oldPublic = db.doc("publicSites/" + from);
  const newPublic = db.doc("publicSites/" + slug);
  return db.runTransaction(async (tx) => {
    const [record, previous, reservation, live, destination] = await tx.getAll(owner, oldKey, newKey, oldPublic, newPublic);
    const site = record.data() as SiteRecord | undefined;
    if (!site || site.ownerId !== uid || site.slug !== from ||
        ("revision" in input && site.revision !== input.revision))
      throw new AppError(409, "홈페이지가 변경됐어요. 새로고침 후 다시 확인해 주세요.");
    const now = Date.now();
    if (!operator && site.addressChangedAt && now < site.addressChangedAt + addressChangeInterval)
      throw new AppError(429, dateK(site.addressChangedAt + addressChangeInterval) + " 이후에 다시 변경할 수 있어요.");
    if ((reservation.exists && reservation.get("ownerId") !== uid) || destination.exists)
      throw new AppError(409, "이미 사용 중인 주소예요. 다른 이름을 입력해 주세요.");
    if ((previous.exists && previous.get("ownerId") !== uid) ||
        (site.status === "published") !== live.exists ||
        (live.exists && (live.get("ownerId") !== uid || live.get("slug") !== from)))
      throw new AppError(409, "기존 주소와 공개 상태를 확인할 수 없어요. 고객센터에 문의해 주세요.");

    // Each generation of a site gets its own target. Moving A → B → C never
    // creates a redirect chain, and deleting a site disconnects every alias.
    const addressId = site.addressId ?? randomUUID();
    const update: AddressUpdate = { slug, draftSlug: slug, revision: site.revision + 1, addressChangedAt: now };
    tx.set(db.doc("addressTargets/" + addressId), { ownerId: uid, slug });
    tx.set(oldKey, { ownerId: uid, addressId });
    tx.set(newKey, { ownerId: uid });
    tx.update(owner, { ...update, addressId });
    if (live.exists) {
      // Move only the last published snapshot, never the current draft.
      tx.create(newPublic, { ...live.data(), slug });
      tx.delete(oldPublic);
    }
    tx.create(db.collection("subscriptions/" + uid + "/events").doc(), {
      at: now, actor, action: "홈페이지 주소 변경", from, slug,
      note: from + " → " + slug + ("reason" in input ? "\n" + input.reason : ""),
    });
    return update;
  });
}
