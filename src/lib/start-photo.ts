import { identitySchema, type Identity } from "./personalize";
import { type SiteImage } from "./schema";
import { START_PHOTO_LIMIT } from "./photo-plan";

export type LocalPhoto = Pick<SiteImage, "id" | "width" | "height"> & { blob: Blob };
export type PhotoPreview = LocalPhoto & { src: string };
type StoredPhoto = Omit<LocalPhoto, "blob"> & { bytes: ArrayBuffer; type: string };
export type StartSession = { id: string; identity: Identity; photoCount: number };
const table = "photos";
const databaseName = "modu-quick-preview";
const expiresAfter = 60 * 60 * 1000;
const last = "modu-starting";
const sessionKey = (id: string) => "modu-" + id;

async function withStore<T>(perform: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(databaseName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(table);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("닫지 않은 시작 창을 확인해 주세요."));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(table, "readwrite");
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      perform(tx.objectStore(table), (value) => {
        result = value;
      });
    });
  } finally {
    db.close();
  }
}

// The URL carries a random setup id only. The matching tab must still have
// the private session marker to restore images. No raw source or EXIF is kept.
export function readSession(id: string | null): StartSession | null {
  if (!id || !/^[a-z0-9-]{12,70}$/i.test(id)) return null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(sessionKey(id)) || "null");
    const parsed = identitySchema.safeParse(raw?.identity ?? raw);
    const n = raw?.photoCount ?? 0;
    return parsed.success && Number.isInteger(n) && n >= 0 && n <= START_PHOTO_LIMIT
      ? { id, identity: parsed.data, photoCount: n }
      : null;
  } catch {
    return null;
  }
}
export async function forgetSession(id: string) {
  let images = true;
  try {
    images = readSession(id)?.photoCount !== 0;
    sessionStorage.removeItem(sessionKey(id));
    if (sessionStorage.getItem(last) === id) sessionStorage.removeItem(last);
  } catch {}
  if (images)
    await withStore<void>((store) => {
      store.delete(id);
    }).catch(() => {});
}
export function sweepExpired() {
  // Delete only this feature's expired sets, including abandoned login flows.
  return withStore<void>((store) => {
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (row.value?.expires <= Date.now()) row.delete();
      row.continue();
    };
  }).catch(() => {});
}
export async function rememberSession(identity: Identity, selection: PhotoPreview[]) {
  const id = crypto.randomUUID();
  const previous = sessionStorage.getItem(last);
  // Some WebKit builds cannot commit a Blob directly to IndexedDB. Keep
  // the encoded bytes and MIME type together, without re-encoding the image.
  const photos = await Promise.all(
    selection.map(
      async ({ blob, id, width, height }): Promise<StoredPhoto> => ({
        id,
        width,
        height,
        bytes: await blob.arrayBuffer(),
        type: blob.type,
      }),
    ),
  );
  if (photos.length)
    await withStore<void>((store) => {
      store.put({ expires: Date.now() + expiresAfter, photos }, id);
    });
  try {
    sessionStorage.setItem(sessionKey(id), JSON.stringify({ identity, photoCount: photos.length }));
    sessionStorage.setItem(last, id);
  } catch (error) {
    await forgetSession(id);
    throw error;
  }
  if (previous && previous !== id) void forgetSession(previous);
  return id;
}
export async function readPhotos(session: StartSession): Promise<LocalPhoto[]> {
  if (!session.photoCount) return [];
  const stored = await withStore<(StoredPhoto | LocalPhoto)[]>((store, done) => {
    const read = store.get(session.id);
    read.onsuccess = () => {
      if (read.result?.expires > Date.now()) done(read.result.photos);
      else {
        store.delete(session.id);
        done([]);
      }
    };
  });
  const photos = stored?.map((photo) => {
    // A preview opened in a previous client can still be resumed.
    if ("blob" in photo) return photo;
    const { id, width, height, bytes, type } = photo;
    if (!(bytes instanceof ArrayBuffer) || !/^image\/(png|jpeg|webp)$/.test(type))
      throw new Error("사진을 다시 골라주세요.");
    return { id, width, height, blob: new Blob([bytes], { type }) };
  });
  if (
    photos?.length !== session.photoCount ||
    photos.some((p) => !p?.blob?.size || p.width <= 0 || p.height <= 0)
  )
    throw new Error("사진을 다시 골라주세요.");
  return photos;
}
export function withSource(file: LocalPhoto): PhotoPreview {
  return { ...file, src: URL.createObjectURL(file.blob) };
}
export function releaseSources(photos: PhotoPreview[]) {
  for (const item of photos) URL.revokeObjectURL(item.src);
}
export async function preparePreview(file: File): Promise<PhotoPreview> {
  const { prepareImage } = await import("./image-client");
  const blob = await prepareImage(file);
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  try {
    await img.decode();
    return {
      id: crypto.randomUUID(),
      width: img.naturalWidth,
      height: img.naturalHeight,
      blob,
      src: img.src,
    };
  } catch {
    URL.revokeObjectURL(img.src);
    throw new Error("사진을 읽을 수 없어요. 다른 파일을 골라주세요.");
  }
}
