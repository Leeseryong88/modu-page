// Keep the check side-effect free so the same transaction can be tested
// against the emulator without loading credentials or starting a cleanup.
function references(content, id) {
  if (!content) return false;
  if (content.blocks?.some((block) => references(block.data, id))) return true;
  return [
    content.hero,
    content.logo,
    content.sharing?.image,
    ...Object.values(content.sectionPhotos ?? {}),
    ...(content.services ?? []).map((service) => service.image),
    ...(content.projects ?? []).map((project) => project.image),
  ].some((image) => image?.id === id);
}

/**
 * @param {import("firebase-admin/firestore").Transaction} tx
 * @param {import("firebase-admin/firestore").DocumentReference} media
 */
export async function isUnusedMedia(tx, media) {
  const parent = media.parent.parent;
  if (!parent || parent.parent.id !== "sites") return false;
  const [siteDoc, mediaDoc] = await tx.getAll(parent, media);
  if (!mediaDoc.exists || mediaDoc.data()?.library === true) return false;
  const site = siteDoc.data();
  if (references(site?.draft, media.id) || references(site?.published, media.id)) return false;

  // Old published photos can predate the library flag. Read the owner's
  // bounded history only for otherwise eligible files. A missing snapshot
  // means that we cannot reliably establish that a photo is unused.
  const history = site?.versions ?? [];
  if (!Array.isArray(history)) return false;
  if (!history.length) return true;
  const versions = parent.collection("versions");
  const refs = [];
  for (const item of history) {
    if (typeof item?.id !== "string" || !item.id || item.id.includes("/")) return false;
    refs.push(versions.doc(item.id));
  }
  const snapshots = await tx.getAll(...refs);
  return snapshots.every((snapshot) => {
    const record = snapshot.data();
    return record?.ownerId === parent.id && record.id === snapshot.id && !!record.draft &&
      !references(record.draft, media.id);
  });
}
