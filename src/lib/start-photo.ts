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
function validKey(id: unknown): id is string {
  return typeof id === "string" && /^[a-z0-9-]{12,70}$/i.test(id);
}

export function readSession(id: string | null, owner: string | null): StartSession | null {
  if (!validKey(id)) return null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(sessionKey(id)) || "null");
    if (!raw || sessionStorage.getItem(last) !== id) return null;
    if (!Number.isFinite(raw.expires) || raw.expires <= Date.now()) {
      void forgetSession(id);
      return null;
    }
    if (raw.owner !== owner && raw.owner !== null) return null;
    const parsed = identitySchema.safeParse(raw.identity);
    const n = raw.photoCount;
    if (!parsed.success || !Number.isInteger(n) || n < 0 || n > START_PHOTO_LIMIT) return null;
    // An anonymous start is allowed to cross the login redirect once.
    // Subsequent reads (including history navigation) must use the same UID.
    if (raw.owner === null && owner) {
      sessionStorage.setItem(sessionKey(id), JSON.stringify({ ...raw, owner }));
    }
    return { id, identity: parsed.data, photoCount: n };
  } catch {
    return null;
  }
}

export async function forgetSession(id: string) {
  if (!validKey(id)) return;
  let images = true;
  try {
    const key = sessionKey(id);
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (sessionStorage.getItem(last) === id) sessionStorage.removeItem(last);
    images = (!raw || JSON.parse(raw)?.photoCount !== 0);
  } catch {}
  if (images)
    await withStore<void>((store) => {
      store.delete(id);
    }).catch(() => {});
}

export async function clearStartData(owner: string) {
  clearProgress(owner);
  try {
    const id = sessionStorage.getItem(last);
    if (validKey(id)) {
      const raw = JSON.parse(sessionStorage.getItem(sessionKey(id)) || "null");
      if (raw?.owner === owner || raw?.owner === null) await forgetSession(id);
    }
  } catch {
    // Logout still has to succeed if browser storage is blocked.
  }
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
async function storePhotos(id: string, selection: PhotoPreview[], expires: number) {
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
      store.put({ expires, photos }, id);
    });
}

// An unfinished form has no server-side state. Keep one marker per tab,
// require the same owner, and never put typed text or photo IDs into the URL.
const pendingKey = "modu-start-in-progress";
export type StartProgress = StartSession & { manual: number | null; coverId?: string; ids: string; expires: number };
export function readProgress(owner: string | null): StartProgress | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(pendingKey) || "null");
    if (!data) return null;
    if (!Number.isFinite(data.expires) || data.expires <= Date.now()) {
      sessionStorage.removeItem(pendingKey);
      if (data.photoCount && validKey(data.id)) void forgetSession(data.id);
      return null;
    }
    if (data.owner !== owner) return null;
    if (!/^[a-z0-9-]{36}$/i.test(data.id) || !Number.isInteger(data.photoCount) ||
        data.photoCount < 0 || data.photoCount > START_PHOTO_LIMIT) return null;
    const name = data.identity?.name;
    if (typeof name !== "string" || name.length > 30) return null;
    const parsed = identitySchema.safeParse({ ...data.identity, name: name.trim() || "-" });
    if (!parsed.success) return null;
    return {
      id: data.id, identity: { ...parsed.data, name }, photoCount: data.photoCount,
      ids: typeof data.ids === "string" ? data.ids : "", expires: data.expires,
      manual: Number.isInteger(data.manual) && data.manual >= 0 && data.manual < 8 ? data.manual : null,
      coverId: typeof data.coverId === "string" ? data.coverId : undefined,
    };
  } catch {
    return null;
  }
}

export function clearProgress(owner: string | null) {
  try {
    const progress = readProgress(owner);
    if (!progress) return;
    sessionStorage.removeItem(pendingKey);
    if (progress.photoCount) void forgetSession(progress.id);
  } catch {
    // The user can still create a site if the temporary store is unavailable.
  }
}

export async function saveProgress(
  owner: string | null, identity: Identity, manual: number | null, photos: PhotoPreview[], coverId?: string,
) {
  const before = readProgress(owner);
  const ids = photos.map((item) => item.id).join(",");
  // Update the expiry of photo bytes and their tab marker together. A
  // keystroke must not extend only the text while the photo set expires.
  const same = before && before.ids === ids && (!photos.length || before.expires - Date.now() > expiresAfter - 60_000);
  const id = same ? before.id : crypto.randomUUID();
  const expires = same && photos.length ? before.expires : Date.now() + expiresAfter;
  sessionStorage.setItem(pendingKey, JSON.stringify({
    owner, id, identity, manual, photoCount: photos.length, coverId, expires, ids,
  }));
  if (same) return;
  if (before?.photoCount) void forgetSession(before.id);
  if (photos.length) {
    await storePhotos(id, photos, expires);
    // The user might have cleared the form or confirmed another selection
    // while the bytes were being written.
    if (readProgress(owner)?.id !== id) void forgetSession(id);
  }
}

export async function rememberSession(identity: Identity, selection: PhotoPreview[], owner: string | null) {
  const id = crypto.randomUUID();
  const previous = sessionStorage.getItem(last);
  const expires = Date.now() + expiresAfter;
  await storePhotos(id, selection, expires);
  try {
    sessionStorage.setItem(sessionKey(id), JSON.stringify({ identity, owner, expires, photoCount: selection.length }));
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
