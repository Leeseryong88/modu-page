"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AddressUpdate } from "@/lib/domains";
import { api, ApiError } from "@/lib/api-client";
import { CONTENT_POLICY } from "@/lib/content-policy";
import {
  contentSchema,
  recoveryContentSchema,
  fieldStep,
  type SiteContent,
  type SiteRecord,
  type ValidationIssue,
} from "@/lib/schema";

type Snapshot = { content: SiteContent; slug: string; revision: number };
type Failure = {
  message: string;
  issues?: ValidationIssue[];
  conflict?: boolean;
  retry?: boolean;
  expired?: boolean;
  publish?: boolean;
};
type Mode = "idle" | "saving" | "publishing";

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

function readBackup(key: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      value &&
      typeof value.slug === "string" &&
      value.slug.length <= 30 &&
      Number.isInteger(value.revision) &&
      recoveryContentSchema.safeParse(value.content).success
    )
      return value as Snapshot;
  } catch {
    /* In private browsing the server remains the source of truth. */
  }
  return null;
}

// A response acknowledges exactly the snapshot sent. Never replace the inputs
// with a server response while the user is typing (including Korean IME).
export function useDraftSave(
  initial: SiteRecord,
  content: SiteContent,
  slug: string,
  paused: boolean,
  started: boolean,
) {
  const key = "modu:editor:" + initial.ownerId;
  const [site, setSite] = useState(initial);
  const [recovery, setRecovery] = useState(() => (started ? null : readBackup(key)));
  const [mode, setMode] = useState<Mode>("idle");
  const [failure, setFailure] = useState<Failure | null>(null);
  const connection = useRef(0);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const lock = useRef(false);
  const [saved, setSaved] = useState(() => JSON.stringify([content, slug]));
  const snapshot = JSON.stringify([content, slug]);
  const dirty = saved !== snapshot;
  const saving = mode !== "idle";

  useEffect(() => {
    if (recovery) return;
    try {
      if (dirty || saving)
        sessionStorage.setItem(key, JSON.stringify({ content, slug, revision: site.revision }));
      else sessionStorage.removeItem(key);
    } catch {
      /* beforeunload also protects work when storage is unavailable. */
    }
  }, [key, dirty, saving, content, slug, site.revision, recovery]);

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
    async (publish = false, trial?:string, beforeCheckout=false) => {
      if (lock.current || recovery || failure?.conflict || (!publish && !dirty && !beforeCheckout)) return false;
      const parsed = contentSchema.safeParse(content);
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
      setMode(publish ? "publishing" : "saving");
      try {
        const next = await api<SiteRecord>(publish ? "/api/site/publish" : "/api/site", {
          method: publish ? "POST" : "PUT",
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            content: parsed.data,
            revision: site.revision,
            ...(publish ? { slug, trial, rights: CONTENT_POLICY } : { draftSlug: slug }),
          }),
        });
        setSite(next);
        setSaved(snapshot);
        return true;
      } catch (e) {
        const response = e instanceof ApiError ? e : null;
        const issues = response?.issues?.map((i) => {
          const path = i.path.replace(/^content\./, "");
          return { path, message: i.message, step: fieldStep(path) };
        });
        const conflict = response?.status === 409 && !issues?.some((i) => i.path === "slug");
        // A reconnect can arrive before a pending fetch reports its network error.
        if (!response && !publish && navigator.onLine && attempt !== connection.current) return false;
        setFailure({
          publish,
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
    [content, slug, dirty, site.revision, snapshot, recovery, failure?.conflict],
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
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [dirty, offline, paused, saving, recovery, failure, save]);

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
      const next = await api<SiteRecord>("/api/site/versions", {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          revision: site.revision,
          ...(id ? { action: "restore", id } : { action: "keep" }),
        }),
      });
      setSite(next);
      if (id) setSaved(JSON.stringify([next.draft, slug]));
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
