"use client";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { Eye, Pencil } from "lucide-react";
import { POLICY, labels, dateK, type Summary } from "@/lib/subscription";
import "./plans.css";
import { publicSiteUrl, SITE_ORIGIN, siteSuffix } from "@/lib/brand";
import { newSlugError, type AddressUpdate } from "@/lib/domains";
import { ChangeAddress } from "./change-address";
import { api } from "@/lib/api-client";
import { imageIds, publishIssues, type SiteContent, type SiteRecord } from "@/lib/schema";
import { SampleReview } from "./studio-guide";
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
  onAddressChange,
  busy,
  saving,
  close,
  restoreFocus,
  share,
  submit,
  checkout,
  feedback,
  focusField,
  samples,
  editSample,
  compareLive,
}: {
  samples: SampleItem[];
  editSample: (part: SitePart, path: string) => void;
  compareLive?: () => void;
  site: SiteRecord;
  content: SiteContent;
  slug: string;
  setSlug: (value: string) => void;
  onAddressChange: (change: AddressUpdate) => void;
  busy: boolean;
  saving: boolean;
  close: () => void;
  restoreFocus: () => void;
  share: () => void;
  submit: (trial?: string) => void;
  checkout: (live: boolean) => void;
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
  const needsSubscription = info?.liveBilling &&
    (info.canStart || (!info.renew && ["expired", "cancelled"].includes(info.state)));
  const useCheckout = needsSubscription || (info?.canStart && info.checkout && !noCard);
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
    (useCheckout || (info.canStart ? trial : ["paid", "trial", "legacy", "support"].includes(info.state)));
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
  const [renamed, setRenamed] = useState(false);
  const suffix = site.slug && newSlugError(site.slug) ? "" : siteSuffix;
  const nameError = !site.slug && slug && newSlugError(slug);
  const pending = publishIssues(content);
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
              {!site.slug && "영문 소문자·숫자·하이픈 3~30자. 처음과 끝은 영문 또는 숫자로 입력해 주세요."}
            </p>
            {site.slug && (
              <ChangeAddress slug={site.slug} revision={site.revision} addressChangedAt={site.addressChangedAt}
                disabled={busy || saving} onChanged={(change) => {
                  onAddressChange(change);
                  setRenamed(true);
                }} />
            )}
            {renamed && <p role="status" className="field-success">주소를 변경했어요. 초안은 그대로예요.</p>}
            {nameError && <p className="field-error" role="status">{nameError}</p>}
            {!site.slug && !nameError && checking && <p role="status">주소 확인 중…</p>}
            {slugResult?.value === slug && (
              <p className={slugResult.available ? "field-success" : "field-error"} role="status">
                {slugResult.message}
              </p>
            )}
          </div>
          <PublishSharing content={content} ownerId={site.ownerId} open={() => follow(share)} />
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
            ) : needsSubscription ? (
              <>
                <strong>홈페이지를 공개하려면 구독이 필요해요</strong>
                <p>{info.canStart
                  ? "정기결제에 동의하고 결제카드를 등록하면 구독이 시작돼요. 첫 1개월(30일)은 무료이고 이후 매월 19,800원(부가세 포함)이 자동 결제돼요."
                  : "무료 이용이 종료됐어요. 월 19,800원(부가세 포함)에 다시 구독할 수 있어요."}</p>
                <p>초안을 저장하고 구독 관리로 이동해요. 구독 후 편집기에서 직접 공개해 주세요.</p>
                <a href="/service/pricing" target="_blank" rel="noopener">요금제</a> ·{" "}
                <a href="/service/refunds" target="_blank" rel="noopener">해지·환불 규정</a>
              </>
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
                  <p>구독을 연장하지 않으면 무료 기간 종료 후 비공개로 바뀌며 초안은 남아요.</p>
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
            onClick={() => (useCheckout ? checkout(!!needsSubscription) : submit(info?.canStart ? POLICY : undefined))}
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
                  : needsSubscription
                    ? "초안 저장하고 구독하러 가기"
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
