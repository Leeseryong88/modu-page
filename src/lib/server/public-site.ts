import { getFirestore } from "firebase-admin/firestore";
import { slugError, type PublicSite } from "@/lib/schema";
import { adminApp } from "./admin-app";

// Read only the published snapshot. No owner, session or editing dependencies.
export async function getPublicSite(slug: string): Promise<PublicSite | null> {
  if (slugError(slug)) return null;
  const doc = await getFirestore(adminApp()).doc(`publicSites/${slug}`).get();
  return doc.exists ? (doc.data() as PublicSite) : null;
}
