"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Eye, Pencil } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/brand";
import { api } from "@/lib/api-client";
import { publishIssues, slugError, type SiteContent, type SiteRecord } from "@/lib/schema";
import { PublishSharing } from "./sharing";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

export function PublishDialog({
  site,
  content,
  slug,
  setSlug,
  busy,
  saving,
  close,
  restoreFocus,
  share,
  preview,
  submit,
  feedback,
  focusField,
}: {
  site: SiteRecord;
  content: SiteContent;
  slug: string;
  setSlug: (value: string) => void;
  busy: boolean;
  saving: boolean;
  close: () => void;
  restoreFocus: () => void;
  share: () => void;
  preview: () => void;
  submit: () => void;
  feedback: ReactNode;
  focusField: (path: string) => void;
}) {
  const [reviewed, setReviewed] = useState(false);
  const [slugResult, setSlugResult] = useState<{ value: string; message: string; available: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const pending = publishIssues(content);
  async function checkSlug(value: string) {
    const invalid = slugError(value);
    if (invalid) {
      setSlugResult({ value, message: invalid, available: false });
      return;
    }
    setChecking(true);
    try {
      const result = await api<{ available: boolean }>(`/api/slugs?slug=${encodeURIComponent(value)}`);
      setSlugResult({
        value,
        available: result.available,
        message: result.available
          ? "사용할 수 있는 주소예요. 공개할 때 확정돼요."
          : "이미 사용 중인 주소예요. 다른 주소를 입력해주세요.",
      });
    } catch (e) {
      setSlugResult({ value, available: false, message: (e as Error).message });
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    if (site.slug || !slug || slugError(slug)) return;
    const timer = setTimeout(() => void checkSlug(slug), 450);
    return () => clearTimeout(timer);
  }, [site.slug, slug]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!busy && !open) close();
      }}
    >
      <DialogContent
        className="publish-dialog"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          restoreFocus();
        }}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <DialogTitle>내 사이트 공개하기</DialogTitle>
        <DialogDescription>주소를 정해 공개하면 링크와 QR 코드가 바로 만들어져요.</DialogDescription>
        <fieldset disabled={busy} className="editor-fieldset">
          <div className="field">
            <label htmlFor={"field-slug"}>
              홈페이지 주소<span className="required">필수</span>
            </label>
            <div className="slug-input">
              <span>{new URL(SITE_ORIGIN).host}/</span>
              <input
                id={"field-slug"}
                value={slug}
                maxLength={30}
                disabled={!!site.slug}
                onChange={(e) => {
                  setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                  setSlugResult(null);
                }}
                placeholder="my-page"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-describedby="slug-help"
              />
            </div>
            <p className="field-hint" id="slug-help">
              영문 소문자·숫자·하이픈 3~30자. 처음과 끝은 영문 또는 숫자. 공개 후 주소는 고정됩니다.
            </p>
            {!site.slug && checking && <p role="status">주소 확인 중…</p>}
            {slugResult?.value === slug && (
              <p className={slugResult.available ? "field-success" : "field-error"} role="status">
                {slugResult.message}
              </p>
            )}
          </div>
          <PublishSharing content={content} ownerId={site.ownerId} open={share} />
          <button className="preview-link" onClick={preview}>
            <Eye size={18} />
            방문자 화면 전체 확인
          </button>
          <div className="publish-checklist">
            <h2>{pending.length ? "공개 전에 확인해 주세요" : "공개할 준비가 되었어요"}</h2>
            {pending.map((issue) => (
              <button key={issue.path} onClick={() => focusField(issue.path)}>
                <span className="check-pending">
                  <Pencil size={14} />
                </span>
                {issue.message}
                <span>수정</span>
              </button>
            ))}
          </div>
          {site.sample && (
            <label className="review-sample">
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
              예시 사진과 문구, 경력·후기·일정을 확인했고 공개해도 좋은 내용만 남겼어요.
            </label>
          )}
          <p className="notice">지금 보이는 초안을 이 주소로 누구나 볼 수 있게 공개해요.</p>
          {feedback}
          <Button className="full-width" onClick={submit} disabled={busy || saving || !!(site.sample && !reviewed)}>
            {busy
              ? "공개 중…"
              : saving
                ? "초안 저장 중…"
                : site.status === "published"
                  ? "공개 내용 업데이트"
                  : site.status === "private"
                    ? "현재 초안으로 다시 공개"
                    : "홈페이지 공개"}
          </Button>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
