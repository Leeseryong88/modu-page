"use client";
import { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { api } from "@/lib/api-client";
import type { SiteContent, SiteRecord } from "@/lib/schema";
import { hasSchedule, liveSchedule } from "@/lib/schedule";
import { BusinessTemplate } from "./business-template";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type Target = { id?: string; draft: boolean };

export function SchedulePreview({
  site,
  target,
  close,
}: {
  site: SiteRecord;
  target: Target;
  close: () => void;
}) {
  const [draft, setDraft] = useState(target.draft);
  const [phone, setPhone] = useState(false);
  const [published, setPublished] = useState<SiteContent>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const canCompare = liveSchedule(site) && hasSchedule(site.draft);
  const content = draft ? site.draft : published;
  const selected = target.id && content?.schedule?.find((item) => item.id === target.id);
  useEffect(() => {
    if (draft || published) return;
    const controller = new AbortController();
    api<SiteContent>("/api/site/schedule", { signal: controller.signal }, site.ownerId)
      .then((data) => {
        if (!controller.signal.aborted) setPublished(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [draft, published, site.ownerId, retry]);
  useEffect(() => {
    if (!content) return;
    const frame = requestAnimationFrame(() => {
      const box = viewport.current;
      if (!box) return;
      const row =
        selected && box.querySelector<HTMLElement>('[data-path="schedule.' + CSS.escape(selected.id) + '"]');
      if (row) {
        row.setAttribute("data-plan-focus", "");
        // Leave room around the chosen entry. Keep the month controls in
        // view when they and the entry fit together, even after a resize.
        const origin = box.getBoundingClientRect().top - box.scrollTop;
        const bounds = row.getBoundingClientRect();
        const month = box.querySelector(".month-controls")?.getBoundingClientRect();
        const start =
          month && bounds.bottom - month.top + 24 <= box.clientHeight
            ? month.top - 12
            : bounds.top - Math.max(12, (box.clientHeight - bounds.height) / 2);
        box.scrollTop = start - origin;
      } else box.scrollTop = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [content, selected, phone]);

  function choose(next: boolean) {
    if (next === draft) return;
    setNotice("");
    setError("");
    setDraft(next);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="plan-preview">
        <header>
          <DialogTitle>일정 미리보기</DialogTitle>
          <DialogDescription>
            {draft
              ? "저장한 초안이에요. 공개된 화면과 다를 수 있어요."
              : "방문자가 보는 현재 공개 일정이에요."}
          </DialogDescription>
        </header>
        <div className="plan-modes">
          {canCompare ? (
            <div role="group" aria-label="미리보기 내용">
              <button type="button" aria-pressed={!draft} onClick={() => choose(false)}>
                공개 화면
              </button>
              <button type="button" aria-pressed={draft} onClick={() => choose(true)}>
                초안
              </button>
            </div>
          ) : (
            <strong>{draft ? "초안" : "공개 화면"}</strong>
          )}
          <div role="group" aria-label="미리보기 화면 크기">
            <button
              type="button"
              aria-label="넓은 화면"
              title="넓은 화면"
              aria-pressed={!phone}
              onClick={() => setPhone(false)}
            >
              <Monitor size={18} />
            </button>
            <button
              type="button"
              aria-label="모바일 화면"
              title="모바일 화면"
              aria-pressed={phone}
              onClick={() => setPhone(true)}
            >
              <Smartphone size={18} />
            </button>
          </div>
        </div>
        {content && target.id && !selected && (
          <p role="status">이 일정은 {draft ? "초안에" : "공개 화면에"} 없어요.</p>
        )}
        {notice && <p role="status">{notice}</p>}
        <div
          className="plan-viewport"
          data-phone={phone}
          ref={viewport}
          onClickCapture={(e) => {
            if (e.target instanceof Element && e.target.closest("a[href]")) {
              e.preventDefault();
              e.stopPropagation();
              setNotice("실제 홈페이지에서는 방문자가 이 일정에 대해 문의할 수 있어요.");
            }
          }}
        >
          {content ? (
            <BusinessTemplate
              key={draft ? "draft" : "published"}
              preview
              previewPart="schedule"
              previewPath={selected ? "schedule." + selected.id : undefined}
              content={content}
              ownerId={site.ownerId}
              slug={draft ? undefined : (site.slug ?? undefined)}
            />
          ) : error ? (
            <p role="alert">
              {error}{" "}
              <button
                className="button button-outline button-sm"
                onClick={() => {
                  setError("");
                  setRetry((n) => n + 1);
                }}
              >
                다시 시도
              </button>
            </p>
          ) : (
            <p role="status">공개 일정을 불러오고 있어요…</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
