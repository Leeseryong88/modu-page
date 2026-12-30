import { checkoutReviewKey } from "./checkout-review";
import type { SiteRecord } from "./schema";

export type DraftWrite = { writeId: string; revision: number };

// A revision bump alone can also be another tab's edit. Only recognize the
// exact owner, request and successor together, including after a restart.
export function acknowledgesWrite(
  site: Pick<SiteRecord, "ownerId" | "revision" | "lastDraftWrite">,
  owner: string,
  write: DraftWrite,
) {
  return (
    site.ownerId === owner &&
    !!write.writeId &&
    site.lastDraftWrite === write.writeId &&
    site.revision === write.revision + 1
  );
}

// A tab owns only its pending copy. Never erase a different window's work
// when an autosave response arrives or when another draft is opened.
export const editorKey = (owner: string) => "modu:editor:" + owner;
export const positionKey = (owner: string) => "modu:position:" + owner;
const backupPrefix = (owner: string) => "modu:pending:" + encodeURIComponent(owner) + ":";

type LocalCopy = { id: string; changedAt: number; data: string };

function pendingKeys(owner: string) {
  const prefix = backupPrefix(owner);
  return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
}

export function readCopies(owner: string) {
  const copies: LocalCopy[] = [];
  try {
    const data = sessionStorage.getItem(editorKey(owner));
    if (data) copies.push({ id: "", changedAt: Infinity, data });
  } catch {
    /* Storage can be disabled independently. */
  }
  try {
    for (const key of pendingKeys(owner)) {
      const data = localStorage.getItem(key);
      if (!data) continue;
      try {
        const value = JSON.parse(data);
        if (value.owner === owner && Number.isFinite(value.changedAt))
          copies.push({ id: key.slice(backupPrefix(owner).length), changedAt: value.changedAt, data });
      } catch {
        /* A corrupt copy must not obscure an intact one. */
      }
    }
  } catch {
    /* Server drafts work without local storage. */
  }
  return copies.sort((a, b) => b.changedAt - a.changedAt);
}

export function keepCopy(owner: string, id: string, data?: string) {
  try {
    const key = backupPrefix(owner) + id;
    if (data) localStorage.setItem(key, data);
    else localStorage.removeItem(key);
  } catch {
    /* The current tab and the beforeunload guard still protect edits. */
  }
}

export function clearEditorData(owner: string) {
  try {
    sessionStorage.removeItem(editorKey(owner));
    sessionStorage.removeItem(checkoutReviewKey(owner));
  } catch {}
  try {
    localStorage.removeItem(positionKey(owner));
    for (const key of pendingKeys(owner)) localStorage.removeItem(key);
  } catch {
    /* Logout must still work without browser storage. */
  }
}
