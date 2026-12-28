import { inPeriod } from "@/lib/subscription";
import { getFirestore, type Transaction } from "firebase-admin/firestore";
import { slugError, type PublicSite } from "@/lib/schema";
import { adminApp } from "./admin-app";

// The common path stays one read. Only a missing snapshot needs an alias
// lookup. This code never reads a member's draft or subscription.
export async function getPublicSite(slug: string, tx?: Transaction): Promise<PublicSite | null> {
  if (slugError(slug)) return null;
  const ref = getFirestore(adminApp()).doc("publicSites/" + slug);
  const doc = await (tx ? tx.get(ref) : ref.get());
  if (!doc.exists) return getForwardedSite(slug, tx);
  const site = doc.data() as PublicSite | undefined;
  return site && site.slug === slug && inPeriod(site) ? site : null;
}

export async function getForwardedSite(slug: string, tx?: Transaction): Promise<PublicSite | null> {
  if (slugError(slug)) return null;
  const db = getFirestore(adminApp());
  const read = (path: string) => tx ? tx.get(db.doc(path)) : db.doc(path).get();
  const alias = (await read("slugs/" + slug)).data();
  if (!alias?.addressId || !alias.ownerId) return null;
  const target = (await read("addressTargets/" + alias.addressId)).data();
  if (!target || target.ownerId !== alias.ownerId || !target.slug || target.slug === slug || slugError(target.slug))
    return null;
  const live = (await read("publicSites/" + target.slug)).data() as PublicSite | undefined;
  return live && live.ownerId === alias.ownerId && live.slug === target.slug && inPeriod(live) ? live : null;
}
