"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, History, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { VERSION_LIMIT, type SiteContent, type SiteRecord, type VersionMeta } from "@/lib/schema";
import { BusinessTemplate } from "./business-template";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import { Button } from "./ui/button";
import "./version-dialog.css";

const labels = {
  published: "공개한 버전",
  replaced: "초안 교체 전",
  manual: "직접 저장",
  restored: "복원하기 전",
};
const date = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Seoul",
});
type Props = {
  site: SiteRecord;
  onChange: (site: SiteRecord, message: string) => void;
  close: () => void;
};

export function VersionDialog({ site, onChange, close }: Props) {
  const records = site.versions ?? [];
  const [selected, select] = useState<{ meta: VersionMeta; draft: SiteContent }>();
  const [busy, setBusy] = useState("");
  const [message, notify] = useState("");
  const request = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const writing = busy === "writing";
  const mutation = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const [confirm, setConfirm] = useState<"delete" | "restore" | null>(null);
  const [stale, setStale] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (confirm) cancel.current?.focus();
    else if (selected) back.current?.focus({ preventScroll: true });
    else if (previous.current) {
      // Returning from the preview mounts a new set of buttons.
      const target = Array.from(list.current?.querySelectorAll("button") ?? []).find(
        (button) => button.dataset.version === previous.current,
      );
      (target ?? title.current)?.focus();
      previous.current = null;
    }
  }, [selected, confirm]);

  async function open(meta: VersionMeta) {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(meta.id);
    notify("");
    try {
      const { draft } = await api<{ draft: SiteContent }>(
        "/api/site/versions?id=" + meta.id,
        {
          signal: controller.signal,
        },
        site.ownerId,
      );
      if (!controller.signal.aborted) select({ meta, draft });
    } catch (e) {
      if (!controller.signal.aborted && e instanceof ApiError && e.status === 404) setStale(true);
      if (!controller.signal.aborted)
        notify(e instanceof ApiError ? e.message : "버전을 불러오지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy("");
    }
  }
  async function write() {
    if (busy || !confirm || !selected || mutation.current) return;
    mutation.current = true;
    setBusy("writing");
    notify("");
    try {
      const next = await api<SiteRecord>(
        "/api/site/versions",
        {
          method: "POST",
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({ action: confirm, id: selected.meta.id, revision: site.revision }),
        },
        site.ownerId,
      );
      if (confirm === "restore") {
        onChange(next, "선택한 버전으로 초안을 복원했어요. 복원 전 초안도 이전 버전에서 확인할 수 있어요.");
        close();
      } else {
        onChange(next, "");
        setConfirm(null);
        select(undefined);
        notify("선택한 버전을 삭제했어요.");
      }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) setStale(true);
      notify(
        e instanceof ApiError
          ? e.message
          : "변경 결과를 확인하지 못했어요. 내 사이트를 새로고침해 확인해 주세요.",
      );
    } finally {
      mutation.current = false;
      setBusy("");
    }
  }

  const deleting = confirm === "delete";
  const name = selected && (selected.meta.name || "이름 없는 초안");
  const stamp = selected && date.format(new Date(selected.meta.createdAt));
  const heading = deleting
    ? "이 버전을 삭제할까요?"
    : confirm
      ? "이 버전으로 복원할까요?"
      : selected
        ? name
        : "이전 버전";
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !writing) {
          if (confirm) {
            setConfirm(null);
            notify("");
          } else close();
        }
      }}
    >
      <DialogContent
        className={"version-dialog" + (selected && !confirm ? " version-view" : "")}
        aria-busy={!!busy}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          title.current?.focus();
        }}
      >
        <DialogTitle ref={title} tabIndex={-1}>
          {heading}
        </DialogTitle>
        <DialogDescription>
          {selected ? (
            <>
              {stamp} · {labels[selected.meta.reason]}
              {confirm && <strong className="version-name">{name}</strong>}
            </>
          ) : (
            <>
              직접 저장하거나 공개한 버전, 초안을 교체하거나 복원하기 전의 모습을 최근 {VERSION_LIMIT}개까지
              보관해요.
            </>
          )}
        </DialogDescription>
        {confirm && selected ? (
          <>
            <p className="version-warning">
              {deleting
                ? "이 기록만 영구 삭제해요. 현재 초안과 공개된 홈페이지에는 영향이 없어요."
                : "지금 초안은 이전 버전에 보관하고 선택한 내용으로 바꿔요. 공개된 홈페이지와 주소는 그대로예요."}
            </p>
            {!deleting && records.length >= VERSION_LIMIT && (
              <p className="version-warning">
                최근 {VERSION_LIMIT}개를 넘겨 가장 오래된 기록은 목록에서 사라져요.
              </p>
            )}
            <div className="version-actions">
              <Button
                ref={cancel}
                variant="outline"
                disabled={writing}
                onClick={() => {
                  setConfirm(null);
                  notify("");
                }}
              >
                취소
              </Button>
              <Button
                variant={deleting ? "destructive" : "default"}
                disabled={writing || stale}
                onClick={() => void write()}
              >
                {writing ? (deleting ? "삭제 중…" : "복원 중…") : deleting ? "영구 삭제" : "초안 복원하기"}
              </Button>
            </div>
          </>
        ) : selected ? (
          <>
            <div key={selected.meta.id} className="site-example-dialog-body version-canvas">
              <BusinessTemplate content={selected.draft} ownerId={site.ownerId} preview />
            </div>
            <div className="version-actions">
              <Button
                variant="outline"
                ref={back}
                onClick={() => {
                  select(undefined);
                  notify("");
                }}
              >
                목록으로
              </Button>
              <Button
                variant="ghost"
                className="version-delete"
                disabled={stale}
                aria-label="이 버전 삭제"
                title="이 버전 삭제"
                onClick={() => setConfirm("delete")}
              >
                <Trash2 size={17} aria-hidden />
                <span>삭제</span>
              </Button>
              <Button disabled={stale} onClick={() => setConfirm("restore")}>
                이 버전으로 초안 복원
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="version-list" ref={list}>
              {records.map((meta) => (
                <button
                  type="button"
                  key={meta.id}
                  data-version={meta.id}
                  disabled={!!busy}
                  onClick={() => {
                    previous.current = meta.id;
                    void open(meta);
                  }}
                >
                  <History size={18} />
                  <span>
                    <strong>{meta.name || "이름 없는 초안"}</strong>
                    <small>
                      {date.format(new Date(meta.createdAt))}{" "}
                      <span className="version-photos">사진 {meta.photos}장</span>
                    </small>
                  </span>
                  <em>{busy === meta.id ? "확인 중…" : labels[meta.reason]}</em>
                  <ChevronRight size={17} />
                </button>
              ))}
              {!records.length && (
                <p>아직 보관한 버전이 없어요. 편집기에서 ‘현재 상태 저장하기’를 눌러 보세요.</p>
              )}
            </div>
          </>
        )}
        <div role="status">{message}</div>
        {stale && (
          <Button variant="outline" onClick={() => location.reload()}>
            내 사이트 새로고침
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
