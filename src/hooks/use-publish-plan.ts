"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { publicationPlan } from "@/lib/publication";
import type { Summary } from "@/lib/subscription";

export function usePublishPlan(owner: string, update: boolean, open: boolean) {
  const [info, setInfo] = useState<Summary>();
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const confirmed = useCallback(
    (next: Summary) => {
      setInfo(next);
      setProblem("");
      retry();
    },
    [retry],
  );
  useEffect(() => {
    let active = true;
    api<Summary>("/api/subscription", { signal: AbortSignal.timeout(12000) }, owner)
      .then((data) => {
        if (active) {
          setInfo(data);
          setProblem("");
        }
      })
      .catch((error) => {
        if (active) {
          setInfo(undefined);
          setProblem(error instanceof Error ? error.message : "구독 정보를 불러오지 못했어요.");
        }
      });
    window.addEventListener("focus", retry);
    window.addEventListener("online", retry);
    return () => {
      active = false;
      window.removeEventListener("focus", retry);
      window.removeEventListener("online", retry);
    };
  }, [attempt, owner, open, retry]);
  return { info, problem, retry, confirmed, ...publicationPlan(info, update) };
}
export type PublishPlan = ReturnType<typeof usePublishPlan>;
