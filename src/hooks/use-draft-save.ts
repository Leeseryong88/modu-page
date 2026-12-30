"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { acknowledgesWrite, editorKey, keepCopy, readCopies, type DraftWrite } from "@/lib/editor-recovery";
import { finishGuide, finishSections } from "@/lib/section-edit";
import type { SectionId } from "@/lib/page-model";
import { guideFor, guideSchema, type GuideState } from "@/lib/editor-guide";
import type { AddressUpdate } from "@/lib/domains";
import { api, ApiError } from "@/lib/api-client";
import { CONTENT_POLICY } from "@/lib/content-policy";
import { checkout } from "@/lib/checkout";
import { POLICY } from "@/lib/subscription";
import {
  contentSchema,
  recoveryContentSchema,
  fieldStep,
  type SiteContent,
  type SiteRecord,
  type ValidationIssue,
} from "@/lib/schema";

type Snapshot = { content: SiteContent; slug: string; revision: number; guide?: GuideState };
type Pending = DraftWrite & { snapshot: string; position: string | undefined };
type Failure = {
  message: string;
  issues?: ValidationIssue[];
  conflict?: boolean;
  retry?: boolean;
  expired?: boolean;
  publish?: boolean;
  finish?: boolean;
  removeSlide?: SectionId;
};
type Mode = "idle" | "saving" | "publishing" | "finishing";
type SaveOptions = {
  publish?: boolean;
  publishAsIs?: true;
  trial?: string;
  beforeCheckout?: boolean;
  testCheckoutVersion?: number;
  finish?: boolean;
  removeSlide?: SectionId;
};

export function downloadDraft(content: SiteContent, slug: string) {
  const href = URL.createObjectURL(
    new Blob([JSON.stringify({ content, slug }, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.download = "modu-draft.json";
  link.href = href;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function readBackup(initial: SiteRecord) {
  const owner = initial.ownerId;
  for (const copy of readCopies(owner))
    try {
      const value = JSON.parse(copy.data);
      if (
        value &&
        (!value.owner || value.owner === owner) &&
        typeof value.slug === "string" &&
        value.slug.length <= 30 &&
        Number.isInteger(value.revision) &&
        (!value.guide || guideSchema.safeParse(value.guide).success) &&
        recoveryContentSchema.safeParse(value.content).success
      ) {
        const ownWrite = value.owner === owner && acknowledgesWrite(initial, owner, value);
        return {
          ...value,
          revision: ownWrite ? initial.revision : value.revision,
          id: copy.id || value.id,
        } as Snapshot & { id?: string; owner?: string };
      }
    } catch {
      /* In private browsing the server remains the source of truth. */
    }
  return null;
}

// Browser storage and Firestore may return fields in different orders.
function guidePosition(guide?: GuideState) {
  return guide && JSON.stringify([guide.mode, guide.current, guide.done, guide.later, guide.kept]);
}

// A response acknowledges exactly the snapshot sent. Never replace the inputs
// with a server response while the user is typing (including Korean IME).
export function useDraftSave(
  initial: SiteRecord,
  content: SiteContent,
  slug: string,
  paused: boolean,
  started: boolean,
  guide?: GuideState,
  suggested = false,
) {
  const owner = initial.ownerId;
  const key = editorKey(owner);
  const [tab] = useState(() => crypto.randomUUID());
  const discarded = useRef<string | null>(null);
  const [site, setSite] = useState(initial);
  const [recovery, setRecovery] = useState(() => (started ? null : readBackup(initial)));
  const [pending, setPending] = useState<Pending | null>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [failure, setFailure] = useState<Failure | null>(null);
  const connection = useRef(0);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const lock = useRef(false);
  // A generated address can go to checkout with the next save, but changing
  // only the editor position is not a content edit. A typed value, even
  // when deliberately cleared, stays part of the recovery snapshot.
  const trackedSlug = suggested ? null : slug;
  const snapshot = JSON.stringify([content, trackedSlug]);
  const position = guidePosition(guide);
  const [saved, setSaved] = useState(snapshot);
  // A local step restored after a quick reload may not have reached the
  // server yet. Show "saved" only once that step is available on another device.
  const [savedPosition, setSavedPosition] = useState(() => guidePosition(initial.guide));
  // Undo during an in-flight save can return to the old snapshot, which may
  // no longer be what is stored by the time we receive the response.
  const changed = saved !== snapshot || (!!pending && pending.snapshot !== snapshot);
  const dirty = changed || !!pending || position !== savedPosition;
  const saving = mode !== "idle";

  useEffect(() => {
    if (recovery) return;
    if (!changed) {
      try {
        sessionStorage.removeItem(key);
      } catch {}
      keepCopy(owner, tab);
      return;
    }
    const data = JSON.stringify({
      id: tab,
      owner,
      changedAt: Date.now(),
      content,
      slug,
      guide,
      writeId: pending?.writeId,
      revision: site.revision,
    });
    try {
      sessionStorage.setItem(key, data);
    } catch {}
    const persist = () => {
      if (discarded.current !== snapshot) keepCopy(owner, tab, data);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") persist();
    };
    // Preserve unsent work if the network drops, Android suspends the tab,
    // or the browser is closed before a save response. A successful save,
    // explicit discard, deletion or sign-out removes the local copy.
    if (offline || failure || document.visibilityState === "hidden") persist();
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    key,
    owner,
    tab,
    changed,
    content,
    slug,
    guide,
    site.revision,
    recovery,
    offline,
    failure,
    snapshot,
    pending,
  ]);

  useEffect(() => {
    function connected() {
      connection.current++;
      setOffline(false);
      // Only retry the interrupted attempt. A later 503 needs its own retry button.
      setFailure((prev) => (prev?.retry && !prev.conflict && !prev.publish ? null : prev));
    }
    function disconnected() {
      setOffline(true);
    }
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
    };
  }, []);

  const save = useCallback(
    async ({
      publish = false,
      publishAsIs,
      trial,
      beforeCheckout = false,
      testCheckoutVersion,
      finish = false,
      removeSlide,
    }: SaveOptions = {}) => {
      if (removeSlide && (publish || beforeCheckout || !content.navigation?.hidden.includes(removeSlide)))
        return false;
      const removing = !!removeSlide || (!!content.navigation?.pendingRemoval?.length && (finish || publish));
      if (
        lock.current ||
        recovery ||
        failure?.conflict ||
        (!publish && !dirty && !beforeCheckout && !removing)
      )
        return false;
      // Calculate a separate candidate. The live document and undo stack are
      // untouched unless the server acknowledges this exact revision.
      const payload = removing ? finishSections(content, removeSlide) : content;
      const sentGuide =
        removing && guide ? guideFor(payload, finishGuide(content, guide, removeSlide)) : guide;
      const sent = removing
        ? { snapshot: JSON.stringify([payload, trackedSlug]), position: guidePosition(sentGuide) }
        : { snapshot, position };
      const parsed = contentSchema.safeParse(payload);
      if (!parsed.success) {
        setFailure({
          message: "입력 내용을 확인한 뒤 저장할 수 있어요.",
          issues: parsed.error.issues.map((i) => {
            const path = i.path.join(".");
            return { path, message: i.message, step: fieldStep(path) };
          }),
        });
        return false;
      }
      if (!navigator.onLine) {
        setOffline(true);
        return false;
      }
      const attempt = connection.current;
      lock.current = true;
      setFailure(null);
      setMode(publish ? "publishing" : removing ? "finishing" : "saving");
      const latest = () => api<SiteRecord>("/api/site", { signal: AbortSignal.timeout(8000) }, owner);
      function acknowledge(next: SiteRecord, sent: Pick<Pending, "snapshot" | "position">) {
        setSite(next);
        setSaved(sent.snapshot);
        setSavedPosition(sent.position);
        setPending(null);
      }
      let write: Pending | null = null;
      try {
        let revision = site.revision;
        if (pending) {
          // A lost response can mean the server already committed. Check
          // before sending a different edit against the old revision.
          const remote = await latest();
          if (acknowledgesWrite(remote, owner, pending)) {
            acknowledge(remote, pending);
            revision = remote.revision;
            if (!publish && sent.snapshot === pending.snapshot && sent.position === pending.position)
              return remote;
          } else if (remote.ownerId !== owner || remote.revision !== pending.revision) {
            throw new ApiError("최신 초안을 확인해 주세요.", 409);
          } else {
            setPending(null);
          }
        }
        if (!publish) {
          write = { writeId: crypto.randomUUID(), revision, ...sent };
          setPending(write);
        }
        // Only the test checkout endpoint can schedule its sandbox transaction.
        // It publishes the exact saved revision and returns the usual editor receipt.
        const next =
          publish && testCheckoutVersion !== undefined
            ? await checkout<SiteRecord>(
                "publish",
                {
                  editor: true,
                  revision,
                  slug,
                  version: testCheckoutVersion,
                  accept: POLICY,
                  rights: CONTENT_POLICY,
                  publishAsIs,
                },
                owner,
              )
            : await api<SiteRecord>(
                publish ? "/api/site/publish" : "/api/site",
                {
                  method: publish ? "POST" : "PUT",
                  signal: AbortSignal.timeout(30000),
                  body: JSON.stringify({
                    content: parsed.data,
                    guide: sentGuide,
                    revision,
                    ...(publish
                      ? { slug, trial, rights: CONTENT_POLICY, publishAsIs }
                      : { draftSlug: slug, writeId: write?.writeId }),
                  }),
                },
                owner,
              );
        acknowledge(next, sent);
        return next;
      } catch (e) {
        const response = e instanceof ApiError ? e : null;
        if (write && (!response || response.status >= 500)) {
          // No automatic replay. A read can resolve an ambiguous outcome.
          const remote = navigator.onLine ? await latest().catch(() => null) : null;
          if (remote && acknowledgesWrite(remote, owner, write)) {
            acknowledge(remote, write);
            return remote;
          }
          // Keep the receipt with the local copy until a retry or restart.
        } else if (write || response?.status === 409) {
          setPending(null);
        }
        const issues = response?.issues?.map((i) => {
          const path = i.path.replace(/^content\./, "");
          return { path, message: i.message, step: fieldStep(path) };
        });
        const conflict = response?.status === 409 && !issues?.some((i) => i.path === "slug");
        // A reconnect can arrive before a pending fetch reports its network error.
        if (!response && !publish && navigator.onLine && attempt !== connection.current) return false;
        setFailure({
          publish,
          removeSlide,
          finish: removing && !publish,
          message: conflict
            ? "다른 창에서 수정했어요. 이 창의 내용을 내려받은 뒤 최신 초안을 확인하세요."
            : (response?.message ?? "저장하지 못했어요. 연결을 확인해 주세요."),
          issues,
          conflict,
          expired: response?.status === 401,
          retry: !response || response.status === 401 || response.status >= 500,
        });
        return false;
      } finally {
        lock.current = false;
        setMode("idle");
      }
    },
    [
      content,
      slug,
      trackedSlug,
      guide,
      dirty,
      site.revision,
      snapshot,
      position,
      recovery,
      failure?.conflict,
      owner,
      pending,
    ],
  );

  useEffect(() => {
    if (
      paused ||
      offline ||
      !dirty ||
      saving ||
      recovery ||
      (failure && !failure.publish) ||
      failure?.conflict
    )
      return;
    const timer = setTimeout(() => void save(), guide ? 700 : 1200);
    return () => clearTimeout(timer);
  }, [dirty, guide, offline, paused, saving, recovery, failure, save]);

  function clearFailure() {
    setFailure((old) => (old?.conflict ? old : null));
  }
  // A version request only operates on an acknowledged revision. Keep the
  // same writer lock as autosave, and never send the page's public slug here.
  async function version(id?: string) {
    if (lock.current || recovery || failure?.conflict || dirty || offline || paused)
      throw new Error("저장 상태와 인터넷 연결을 확인한 뒤 다시 시도해 주세요.");
    lock.current = true;
    setMode("saving");
    try {
      const next = await api<SiteRecord>(
        "/api/site/versions",
        {
          method: "POST",
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            revision: site.revision,
            ...(id ? { action: "restore", id } : { action: "keep" }),
          }),
        },
        owner,
      );
      setSite(next);
      if (id) {
        setSaved(JSON.stringify([next.draft, trackedSlug]));
        setSavedPosition(guidePosition(next.guide));
      }
      return next;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setFailure({ message: e.message, conflict: true });
      throw e;
    } finally {
      lock.current = false;
      setMode("idle");
    }
  }
  function discardBackup() {
    if (recovery?.id) keepCopy(owner, recovery.id);
    if (!recovery) {
      discarded.current = snapshot;
      keepCopy(owner, tab);
    }
    try {
      sessionStorage.removeItem(key);
    } catch {}
    setRecovery(null);
  }
  return {
    site,
    acceptAddress(change: AddressUpdate) {
      setSite((previous) => ({ ...previous, ...change }));
      // The address transaction never saves pending edits.
      if (!dirty) setSaved(JSON.stringify([content, change.slug]));
    },
    dirty,
    changed,
    saving,
    mode,
    offline,
    save,
    version,
    failure,
    clearFailure,
    recovery,
    discardBackup,
  };
}
