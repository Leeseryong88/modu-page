"use client";
import { useEffect, useRef, useState } from "react";
import { FileDown, FileUp, FolderOpen } from "lucide-react";
import { api } from "@/lib/api-client";
import { parseDraftFile, MAX_DRAFT_FILE_BYTES } from "@/lib/draft-file";
import { imageIds, type SiteContent, type SiteImage } from "@/lib/schema";
import { mediaUrl } from "@/lib/media";
import { downloadDraft } from "@/hooks/use-draft-save";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import { Button } from "./ui/button";

async function hasPhotos(content: SiteContent, signal: AbortSignal) {
  const missing = new Set(imageIds(content));
  let cursor: string | null = null;
  while (missing.size) {
    const url: string = "/api/media" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
    const page: { images: SiteImage[]; cursor: string | null } = await api(url, { signal });
    for (const image of page.images) missing.delete(image.id);
    if (!page.cursor) break;
    cursor = page.cursor;
  }
  return missing.size === 0;
}

export function DraftFiles({
  content,
  slug,
  ownerId,
  disabled,
  canRestore,
  restore,
}: {
  content: SiteContent;
  slug: string;
  ownerId: string;
  disabled: boolean;
  canRestore: boolean;
  restore: (draft: SiteContent) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState<SiteContent | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => request.current?.abort(), []);

  function changeOpen(value: boolean) {
    request.current?.abort();
    setOpen(value);
    setReady(null);
    setPending(false);
    setError("");
  }
  async function select(file: File) {
    request.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setReady(null);
    setError("");
    setPending(true);
    try {
      if (file.size > MAX_DRAFT_FILE_BYTES) {
        setError("파일이 너무 커요. 보관함에서 내려받은 2MB 이하 초안 파일을 선택해 주세요.");
        return;
      }
      const data = parseDraftFile(await file.text(), content);
      if (signal.aborted) return;
      if (!data) {
        setError("초안 형식이나 링크를 확인할 수 없어요. 이즈마이페이지에서 내려받은 초안 파일을 선택해 주세요.");
        return;
      }
      const found = await hasPhotos(data, signal);
      if (signal.aborted) return;
      if (!found) {
        setError("이 보관함에 없는 사진이 있어요. 초안을 만들었던 계정으로 다시 확인해 주세요.");
        return;
      }
      setReady(data);
    } catch {
      if (!signal.aborted) setError("파일과 보관함을 확인하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      if (!signal.aborted) setPending(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <button className="draft-files-trigger" disabled={disabled}>
          <FolderOpen size={17} />
          초안 파일 저장·불러오기
        </button>
      </DialogTrigger>
      <DialogContent className="draft-files">
        <DialogTitle>초안 파일</DialogTitle>
        <DialogDescription>
          파일에는 글과 연락처, 디자인과 사진 배치가 담겨요. 사진은 내 보관함에서 가져와요.
        </DialogDescription>
        <Button variant="outline" onClick={() => downloadDraft(content, slug)}>
          <FileDown size={18} />
          현재 초안 내려받기
        </Button>
        <Button variant="outline" disabled={!canRestore || pending} onClick={() => input.current?.click()}>
          <FileUp size={18} /> {ready || error ? "다른 파일 선택" : "초안 파일 선택"}
        </Button>
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="초안 파일 불러오기"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void select(file);
          }}
        />
        <div role="status">
          {!canRestore ? (
            <p>저장 상태와 연결을 확인한 후 파일을 불러올 수 있어요.</p>
          ) : pending ? (
            <p>글과 사진을 확인하고 있어요…</p>
          ) : null}
          {error && <p className="field-error">{error}</p>}
          {ready && (
            <>
              <div className="draft-files-summary">
                {ready.hero && (
                  <img src={mediaUrl(ownerId, ready.hero, undefined, "thumb")} width="72" height="60" alt="" />
                )}
                <div>
                  <strong>{ready.name || "이름 없는 초안"}</strong>
                  <span>사진 {imageIds(ready).length}장</span>
                </div>
              </div>
              <p>
                현재 초안을 이 내용으로 바꾸고 자동 저장해요. 공개 중인 홈페이지와 주소는 그대로예요. 실행 취소로
                되돌릴 수 있어요.
              </p>
            </>
          )}
        </div>
        {ready && (
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => changeOpen(false)}>
              취소
            </Button>
            <Button
              disabled={!canRestore}
              onClick={() => {
                changeOpen(false);
                restore(ready);
              }}
            >
              이 초안으로 복원
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
