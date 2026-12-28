"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { Eye, Pencil } from "lucide-react";
import { POLICY, labels, dateK, type Summary } from "@/lib/subscription";
import "./plans.css";
import { publicSiteUrl, SITE_ORIGIN, siteSuffix } from "@/lib/brand";
import { newSlugError } from "@/lib/domains";
import { api } from "@/lib/api-client";
import { imageIds, publishIssues, type SiteContent, type SiteRecord } from "@/lib/schema";
import { SampleReview } from "./studio-guide";
import { qualityCheck } from "@/lib/quality-check";
import { polishDesign } from "@/lib/design-assist";
import "./quality-check.css";
import type { SampleItem } from "@/lib/sample-review";
import type { SitePart } from "@/lib/page-model";
import { PublishSharing } from "./sharing";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { ContentCheck } from "./content-check";
import { CONTENT_POLICY } from "@/lib/content-policy";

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
  checkout,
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
  submit: (trial?: string) => void;
  checkout: () => void;
  feedback: ReactNode;
  focusField: (path: string) => void;
}) {
  const [info, setInfo] = useState<Summary>();
  const [problem, setProblem] = useState("");
  const [retry, setRetry] = useState(0);
  const [trial, setTrial] = useState(false);
  const [rights, setRights] = useState(false);
  const confirmed = site.publicationCheck?.policy === CONTENT_POLICY;
  const [noCard, setNoCard] = useState(false);
  const useCheckout = info?.canStart && info.checkout && !noCard;
  useEffect(() => {
    let live = true;
    api<Summary>("/api/subscription")
      .then((data) => {
        if (live) {
          setInfo(data);
          setProblem("");
        }
      })
      .catch((e) => {
        if (live) setProblem(e.message);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  const allowed =
    info &&
    (info.canStart ? useCheckout || trial : ["paid", "trial", "legacy", "support"].includes(info.state));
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
  const suffix = site.slug && newSlugError(site.slug) ? "" : siteSuffix;
  const nameError = !site.slug && slug && newSlugError(slug);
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
    const invalid = newSlugError(value);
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
    if (site.slug || !slug || newSlugError(slug)) return;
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
              {!suffix && <span>{new URL(SITE_ORIGIN).host}/</span>}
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
                aria-invalid={!!nameError}
              />
              {suffix && <span className="slug-suffix">{suffix}</span>}
            </div>
            <p className="field-hint" id="slug-help">
              {suffix && !nameError && <strong className="slug-preview">{publicSiteUrl(slug || "my-page")}</strong>}
              영문 소문자·숫자·하이픈 3~30자. 처음과 끝은 영문 또는 숫자. 공개 후에는 주소를 바꿀 수 없어요.
            </p>
            {nameError && <p className="field-error" role="status">{nameError}</p>}
            {!site.slug && !nameError && checking && <p role="status">주소 확인 중…</p>}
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
          <div className="mp-publish">
            {!info ? (
              problem ? (
                <p role="alert">
                  {problem}{" "}
                  <button type="button" onClick={() => setRetry((v) => v + 1)}>
                    다시 확인
                  </button>
                </p>
              ) : (
                "공개 이용 기간 확인 중…"
              )
            ) : info.canStart ? (
              <>
                <strong>오늘 0원 · 첫 한 달 무료</strong>
                <p>
                  공개에 성공한 날부터 계정당 한 번 이용해요. 체험 중 해지하면 즉시 비공개가 돼요. 이후 요금은
                  월 19,800원(부가세 포함)입니다.
                </p>
                {useCheckout ? (
                  <p>
                    초안을 저장하고 토스페이먼츠에서 테스트 카드를 등록해요. 다음 화면에서 최종 확인하면
                    공개돼요. 실제 청구는 없어요.
                  </p>
                ) : (
                  <p>자동 청구 없이 한 달 뒤 비공개로 바뀌며 초안은 남아요.</p>
                )}
                <a href="/service/pricing" target="_blank" rel="noopener">
                  요금제
                </a>{" "}
                ·{" "}
                <a href="/service/refunds" target="_blank" rel="noopener">
                  해지·환불 규정
                </a>
                {info.checkout && (
                  <label>
                    <input
                      type="checkbox"
                      checked={noCard}
                      onChange={(e) => {
                        setNoCard(e.target.checked);
                        setTrial(false);
                      }}
                    />
                    카드 등록 없이 무료 기간만 이용할게요.
                  </label>
                )}
                {!useCheckout && (
                  <label>
                    <input type="checkbox" checked={trial} onChange={(e) => setTrial(e.target.checked)} />
                    무료 구독 조건을 확인하고 시작합니다.
                  </label>
                )}
              </>
            ) : (
              <>
                <strong>{labels[info.state]}</strong>
                <p>
                  {allowed
                    ? info.end
                      ? dateK(info.end) + "까지 공개할 수 있어요."
                      : "기존에 공개한 주소는 그대로 유지해요."
                    : "공개하려면 유효한 구독이 필요해요. 제작과 저장은 계속 무료예요."}
                </p>
                <a href="/dashboard/subscription" target="_blank" rel="noopener">
                  구독 관리
                </a>
              </>
            )}
          </div>
          {!useCheckout &&
            (confirmed ? (
              <p style={{ fontSize: 14, marginBlock: 12 }}>
                공개·업데이트하면{" "}
                <a
                  style={{ textDecoration: "underline" }}
                  href="/terms#content-policy"
                  target="_blank"
                  rel="noopener"
                >
                  게시 권한과 공개 기준
                </a>
                을 다시 확인한 것으로 기록돼요.
              </p>
            ) : (
              <ContentCheck checked={rights} onChange={setRights} />
            ))}
          {feedback}
          <Button
            className="full-width"
            onClick={() => (useCheckout ? checkout() : submit(info?.canStart ? POLICY : undefined))}
            disabled={
              !allowed ||
              (!useCheckout && !confirmed && !rights) ||
              busy ||
              saving ||
              (requiresReview && !reviewed) ||
              (!!useCheckout &&
                !site.slug &&
                (!!nameError || checking || (slugResult?.value === slug && !slugResult.available)))
            }
          >
            {busy
              ? "공개 중…"
              : saving
                ? "초안 저장 중…"
                : !info
                  ? "구독 확인 중…"
                  : info.canStart
                    ? useCheckout
                      ? "구독 및 결제 확인으로 이동"
                      : "무료 구독 시작하고 공개"
                    : !allowed
                      ? "구독 확인 필요"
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
