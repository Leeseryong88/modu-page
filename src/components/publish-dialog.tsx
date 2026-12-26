"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { Eye, Pencil } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/brand";
import { api } from "@/lib/api-client";
import { imageIds, publishIssues, slugError, type SiteContent, type SiteRecord } from "@/lib/schema";
import { SampleReview } from "./studio-guide";
import { qualityCheck } from "@/lib/quality-check";
import { polishDesign } from "@/lib/design-assist";
import "./quality-check.css";
import type { SampleItem } from "@/lib/sample-review";
import type { SitePart } from "@/lib/page-model";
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
  samples,
  editSample,
  compareLive,
  polish,
  previewPhone,
}: {
  polish: () => void;
  previewPhone: () => void;
  samples: SampleItem[];
  editSample: (part: SitePart, path: string) => void;
  compareLive?: () => void;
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
  const moving = useRef(false);
  function follow(visit: () => void) {
    moving.current = true;
    visit();
  }
  const [slugResult, setSlugResult] = useState<{ value: string; message: string; available: boolean } | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const pending = publishIssues(content);
  const [today] = useState(() => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10));
  const suggestions = qualityCheck(content, today);
  const hasPolish = polishDesign(content).notes.length > 0;
  const publishedIds = new Set(site.published ? imageIds(site.published) : []);
  const requiresReview =
    (!!site.sample && !site.exampleOrigin) ||
    (!!samples.length && (!!site.sample || !site.published)) ||
    samples.some((item) => item.image && !publishedIds.has(item.image.id));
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
          if (!moving.current) restoreFocus();
        }}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <DialogTitle>{site.status === "published" ? "공개 내용 업데이트" : "내 사이트 공개하기"}</DialogTitle>
        <DialogDescription>
          {site.status === "published"
            ? "업데이트하면 현재 주소에 새 내용이 표시돼요."
            : "주소를 정해 공개하면 링크와 QR 코드가 바로 만들어져요."}
        </DialogDescription>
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
          <PublishSharing content={content} ownerId={site.ownerId} open={() => follow(share)} />
          <button className="preview-link" onClick={() => follow(preview)}>
            <Eye size={18} />
            방문자 화면 전체 확인
          </button>
          {compareLive && (
            <button className="preview-link" onClick={() => follow(compareLive)}>
              <Eye size={18} />
              현재 공개본과 비교
            </button>
          )}
          <div className="publish-checklist">
            <h2>
              {pending.length || (requiresReview && !reviewed)
                ? "공개 전에 확인해 주세요"
                : "공개할 준비가 되었어요"}
            </h2>
            {pending.map((issue) => (
              <button key={issue.path} onClick={() => follow(() => focusField(issue.path))}>
                <span className="check-pending">
                  <Pencil size={14} />
                </span>
                {issue.message}
                <span>수정</span>
              </button>
            ))}
          </div>
          {!!(suggestions.length || hasPolish) && (
            <details className="quality-check">
              <summary>
                한 번 더 다듬기{suggestions.length ? " · " + suggestions.length + "곳" : ""}
                <span>선택</span>
              </summary>
              <p>의도한 구성이라면 그대로 공개해도 돼요.</p>
              {suggestions.map((s, i) => (
                <button
                  type="button"
                  key={s.part + "." + s.path + i}
                  onClick={() => follow(() => editSample(s.part, s.path))}
                >
                  <span>{s.message}</span>
                  <b>확인</b>
                </button>
              ))}
              <div>
                <button type="button" onClick={() => follow(previewPhone)}>
                  휴대전화로 보기
                </button>
                {hasPolish && (
                  <button type="button" onClick={() => follow(polish)}>
                    디자인 다듬기
                  </button>
                )}
              </div>
            </details>
          )}
          <SampleReview
            content={content}
            items={samples}
            ownerId={site.ownerId}
            edit={(part, path) => follow(() => editSample(part, path))}
          />
          {requiresReview && (
            <label className="review-sample">
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
              예시 사진과 문구, 경력·후기·일정을 확인했고 공개해도 좋은 내용만 남겼어요.
            </label>
          )}
          <p className="notice">지금 보이는 초안을 이 주소로 누구나 볼 수 있게 공개해요.</p>
          {feedback}
          <Button
            className="full-width"
            onClick={submit}
            disabled={busy || saving || (requiresReview && !reviewed)}
          >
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
