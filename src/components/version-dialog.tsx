"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, History, Save } from "lucide-react";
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
const date = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" });
type Props = {
  site: SiteRecord;
  canWrite: boolean;
  version: (id?: string) => Promise<void>;
  close: () => void;
};

export function VersionDialog({ site, canWrite, version, close }: Props) {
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
  const alreadySaved = records[0]?.reason === "manual" && records[0].revision === site.revision;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (selected) back.current?.focus({ preventScroll: true });
    else if (previous.current) {
      // Returning from the preview mounts a new set of buttons.
      const target = Array.from(list.current?.querySelectorAll("button") ?? []).find(
        (button) => button.dataset.version === previous.current,
      );
      (target ?? title.current)?.focus();
      previous.current = null;
    }
  }, [selected]);

  async function open(meta: VersionMeta) {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(meta.id);
    notify("");
    try {
      const { draft } = await api<{ draft: SiteContent }>("/api/site/versions?id=" + meta.id, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) select({ meta, draft });
    } catch (e) {
      if (!controller.signal.aborted)
        notify(e instanceof ApiError ? e.message : "버전을 불러오지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy("");
    }
  }
  async function write(id?: string) {
    if (busy || !canWrite) return;
    setBusy("writing");
    notify("");
    try {
      await version(id);
      if (!id) notify("현재 초안을 별도로 저장했어요.");
    } catch (e) {
      notify(
        e instanceof ApiError
          ? e.message
          : "저장 결과를 확인하지 못했어요. 연결을 확인하고 최신 버전을 열어 주세요.",
      );
    } finally {
      setBusy("");
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !writing) close();
      }}
    >
      <DialogContent
        className={"version-dialog" + (selected ? " version-view" : "")}
        aria-busy={!!busy}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          title.current?.focus();
        }}
      >
        <DialogTitle ref={title} tabIndex={-1}>
          {selected ? labels[selected.meta.reason] : "이전 버전"}
        </DialogTitle>
        <DialogDescription>
          {selected
            ? date.format(new Date(selected.meta.createdAt)) +
              " · 지금 초안은 별도로 보관해요. 공개된 사이트와 주소는 그대로예요."
            : "직접 저장하거나 공개한 내용과 초안을 바꾸기 전의 모습을 최근 " +
              VERSION_LIMIT +
              "개까지 보관해요."}
        </DialogDescription>
        {selected ? (
          <>
            <div key={selected.meta.id} className="site-example-dialog-body version-canvas">
              <BusinessTemplate content={selected.draft} ownerId={site.ownerId} preview />
            </div>
            <div className="version-actions">
              <Button
                variant="outline"
                ref={back}
                disabled={writing}
                onClick={() => {
                  select(undefined);
                  notify("");
                }}
              >
                목록으로
              </Button>
              <Button disabled={writing || !canWrite} onClick={() => void write(selected.meta.id)}>
                {writing ? "복원 중…" : "이 버전으로 초안 복원"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              disabled={!!busy || !canWrite || !!alreadySaved || !site.revision}
              onClick={() => void write()}
            >
              <Save size={17} />
              {writing ? "저장 중…" : alreadySaved ? "현재 버전 저장됨" : "지금 초안 따로 저장"}
            </Button>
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
                      {date.format(new Date(meta.createdAt))} · 사진 {meta.photos}장
                    </small>
                  </span>
                  <em>{busy === meta.id ? "확인 중…" : labels[meta.reason]}</em>
                  <ChevronRight size={17} />
                </button>
              ))}
              {!records.length && <p>다른 디자인을 시도하기 전에 현재 모습을 저장해 두세요.</p>}
            </div>
          </>
        )}
        <div role="status">
          {message || (!canWrite && !writing ? "자동 저장과 연결 상태를 확인한 뒤 이용해 주세요." : "")}
        </div>
      </DialogContent>
    </Dialog>
  );
}
