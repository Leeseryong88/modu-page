"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { startEditorHref, type StartMode } from "@/lib/start-path";

// Existing members can keep working in the open preview. For everyone else,
// the dashboard guard completes session verification and any required consent.
export function useDraftAccess() {
  const { user, loading, agreed } = useAuth();
  const router = useRouter();
  const owner = !loading && agreed && user ? user.uid : null;
  function requireAccess(source: string, mode: StartMode) {
    if (owner) return owner;
    const next = startEditorHref(source, mode);
    router.push(loading || user ? next : "/login?next=" + encodeURIComponent(next));
    return null;
  }
  function editorHref(source: string, mode: StartMode) {
    const next = startEditorHref(source, mode);
    return loading || user ? next : "/login?next=" + encodeURIComponent(next);
  }
  return { owner, accountId: user?.uid ?? null, requireAccess, editorHref };
}
