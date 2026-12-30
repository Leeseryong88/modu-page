"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Eye, Globe2 } from "lucide-react";
import { POLICY, labels, dateK, PRICE } from "@/lib/subscription";
import "./plans.css";
import type { PublishPlan } from "@/hooks/use-publish-plan";
import { publicSiteUrl, SITE_ORIGIN, siteSuffix } from "@/lib/brand";
import { newSlugError, type AddressUpdate } from "@/lib/domains";
import { ChangeAddress } from "./change-address";
import { api } from "@/lib/api-client";
import { useStartKeyboard } from "@/hooks/use-start-keyboard";
import type { SiteContent, SiteRecord } from "@/lib/schema";
import { PublishSharing } from "./sharing";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./publication-dialog.css";

export function PublishDialog({
  plan,
  reviewedOnReturn,
  rights,
  setRights,
  site,
  content,
  slug,
  setSlug,
  onAddressChange,
  busy,
  saving,
  close,
  share,
  submit,
  checkout,
  feedback,
  compareLive,
  review,
  save,
  pending,
  blocked,
  notice,
  needsInput,
}: {
  plan: PublishPlan;
  reviewedOnReturn: boolean;
  rights: boolean;
  setRights: (checked: boolean) => void;
  compareLive?: () => void;
  site: SiteRecord;
  content: SiteContent;
  slug: string;
  setSlug: (value: string) => void;
  onAddressChange: (change: AddressUpdate) => void;
  busy: boolean;
  saving: boolean;
  close: () => void;
  share: () => void;
  submit: (trial?: string) => void;
  checkout: (live: boolean) => void;
  feedback: ReactNode;
  review: ReactNode;
  save: () => void;
  pending: boolean;
  blocked: boolean;
  notice: string;
  needsInput: boolean;
}) {
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
  useStartKeyboard(dialog);
  const { info, problem, retry, route, label } = plan;
  const [noCard, setNoCard] = useState(false);
  const [warning, setWarning] = useState("");
  const sandbox = route === "sandbox" || (route === "test" && noCard);
  const needsSubscription = route === "subscribe";
  const useCheckout = needsSubscription || (route === "test" && !noCard);
  const acknowledged = rights || reviewedOnReturn;
  const disabled = busy || saving || blocked || plan.blocked || needsInput || !acknowledged;
  const [slugResult, setSlugResult] = useState<{ value: string; message: string; available: boolean } | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const [renamed, setRenamed] = useState(false);
  const suffix = site.slug && newSlugError(site.slug) ? "" : siteSuffix;
  const nameError = !site.slug && slug && newSlugError(slug);
  async function checkSlug(value: string, signal: AbortSignal) {
    const invalid = newSlugError(value);
    if (invalid) {
      setSlugResult({ value, message: invalid, available: false });
      return;
    }
    setChecking(true);
    try {
      const result = await api<{ available: boolean }>(`/api/slugs?slug=${encodeURIComponent(value)}`, {
        signal,
      });
      if (signal.aborted) return;
      setSlugResult({
        value,
        available: result.available,
        message: result.available
          ? "사용할 수 있는 주소예요. 공개할 때 확정돼요."
          : "이미 사용 중인 주소예요. 다른 주소를 입력해주세요.",
      });
    } catch (e) {
      if (!signal.aborted) setSlugResult({ value, available: false, message: (e as Error).message });
    } finally {
      if (!signal.aborted) setChecking(false);
    }
  }

  useEffect(() => {
    if (site.slug || !slug || newSlugError(slug)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => void checkSlug(slug, controller.signal), 450);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [site.slug, slug]);

  function requestPublication() {
    if (disabled) return;
    if (!site.slug && (!slug || nameError || (slugResult?.value === slug && !slugResult.available))) {
      setWarning("홈페이지 주소를 확인해 주세요.");
      document.getElementById("field-slug")?.focus();
      return;
    }
    setWarning("");
    if (useCheckout) checkout(needsSubscription);
    else submit(sandbox ? POLICY : undefined);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!busy && !open) close();
      }}
    >
      <DialogContent
        ref={setDialog}
        className="publication-dialog"
        aria-busy={busy}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header className="publication-head">
          <Globe2 aria-hidden size={23} />
          <div>
            <DialogTitle tabIndex={-1}>공개 전 최종 확인</DialogTitle>
            <DialogDescription>
              {sandbox
                ? "첫 달 무료 · 자동 결제 없이 한 달간 공개돼요."
                : needsSubscription && info?.liveBilling
                  ? info.canStart
                    ? "첫 달 무료 · 이후 월 19,800원 자동 결제"
                    : "월 19,800원 자동 결제 · 결제 전 다시 확인해요."
                  : site.status === "published"
                    ? "기존 주소에 지금 내용이 표시돼요."
                    : "내용을 바꾸지 않아도 공개할 수 있어요."}
            </DialogDescription>
          </div>
        </header>
        <div className="publication-body">
          {review}
          <section className="publication-settings" aria-label="공개 설정">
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
                      setChecking(false);
                      setWarning("");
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
                  {suffix && !nameError && (
                    <strong className="slug-preview">{publicSiteUrl(slug || "my-page")}</strong>
                  )}
                  {!site.slug &&
                    "영문 소문자·숫자·하이픈 3~30자. 처음과 끝은 영문 또는 숫자로 입력해 주세요."}
                </p>
                {site.slug && (
                  <ChangeAddress
                    slug={site.slug}
                    revision={site.revision}
                    addressChangedAt={site.addressChangedAt}
                    disabled={busy || saving}
                    onChanged={(change) => {
                      onAddressChange(change);
                      setRenamed(true);
                    }}
                  />
                )}
                {renamed && (
                  <p role="status" className="field-success">
                    주소를 변경했어요. 초안은 그대로예요.
                  </p>
                )}
                {nameError && (
                  <p className="field-error" role="status">
                    {nameError}
                  </p>
                )}
                {!site.slug && !nameError && checking && <p role="status">주소 확인 중…</p>}
                {slugResult?.value === slug && (
                  <p className={slugResult.available ? "field-success" : "field-error"} role="status">
                    {slugResult.message}
                  </p>
                )}
              </div>

              <details className="publish-extras">
                <summary>공유 사진과 검색 정보</summary>
                <PublishSharing content={content} ownerId={site.ownerId} open={share} />
              </details>
              {compareLive && (
                <button type="button" className="preview-link" onClick={compareLive}>
                  <Eye size={18} /> 현재 공개본과 비교
                </button>
              )}
              <div className="mp-publish">
                {!info ? (
                  problem ? (
                    <p role="alert">
                      {problem}{" "}
                      <button type="button" onClick={retry}>
                        다시 확인
                      </button>
                    </p>
                  ) : (
                    "공개 이용 기간 확인 중…"
                  )
                ) : needsSubscription ? (
                  <>
                    <strong>
                      {info.canStart
                        ? "첫 1개월(30일) 무료"
                        : "월 " + PRICE.toLocaleString("ko-KR") + "원 구독"}
                    </strong>
                    {info.liveBilling ? (
                      <>
                        <p>
                          {info.canStart
                            ? "카드를 등록해 구독하면 첫 30일은 0원이에요. 이후 "
                            : "첫 달 무료 혜택을 이미 사용했어요. 구독하면 오늘부터 "}
                          매월 19,800원(부가세 포함)이 자동 결제돼요.
                        </p>
                        <p>
                          초안을 저장한 뒤 결제 화면으로 이동해요. 구독 후 여기로 돌아와 공개를 마쳐 주세요.
                        </p>
                      </>
                    ) : (
                      <p>
                        초안을 저장하고 구독 관리로 이동해요. 현재 이 환경에서는 실제 결제를 진행할 수 없어요.
                      </p>
                    )}
                    <a href="/service/pricing" target="_blank" rel="noopener">
                      요금제
                    </a>{" "}
                    ·{" "}
                    <a href="/service/refunds" target="_blank" rel="noopener">
                      해지·환불 규정
                    </a>
                  </>
                ) : sandbox || route === "test" ? (
                  <>
                    <strong>오늘 0원 · 첫 한 달 무료</strong>
                    <p>처음 공개한 날부터 계정당 한 번 이용해요. 체험 중 해지하면 즉시 비공개로 바뀌어요.</p>
                    {useCheckout ? (
                      <p>
                        초안을 저장하고 토스페이먼츠에서 테스트 카드를 등록해요. 다음 화면에서 최종 확인하면
                        공개돼요. 실제 청구는 없어요.
                      </p>
                    ) : (
                      <p>무료 기간이 끝나면 자동 결제 없이 비공개로 바뀌고 초안은 남아요.</p>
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
                        이용 방법
                        <select
                          value={noCard ? "trial" : "test"}
                          onChange={(e) => {
                            setNoCard(e.target.value === "trial");
                            setRights(false);
                          }}
                        >
                          <option value="test">테스트 카드 등록</option>
                          <option value="trial">카드 없이 무료 기간만 이용</option>
                        </select>
                      </label>
                    )}
                  </>
                ) : (
                  <>
                    <strong>{labels[info.state]}</strong>
                    <p>
                      {route === "publish"
                        ? info.end
                          ? dateK(info.end) + "까지 공개할 수 있어요."
                          : "기존에 공개한 주소는 그대로 유지해요."
                        : "이 계정은 공개가 제한되었어요. 고객센터에 문의해 주세요."}
                    </p>
                    <a href="/dashboard/subscription" target="_blank" rel="noopener">
                      구독 관리
                    </a>
                  </>
                )}
              </div>
            </fieldset>
          </section>
        </div>
        <footer className="publication-footer">
          {feedback || (notice && <p role="status">{notice}</p>)}
          {warning && (
            <p className="field-error" role="alert">
              {warning}
            </p>
          )}
          <form
            id="publish-site"
            onSubmit={(e) => {
              e.preventDefault();
              requestPublication();
            }}
          >
            {reviewedOnReturn ? (
              <p className="publisher-confirmed">
                구독 전에 확인한 초안이에요. 공개 버튼을 누르면 바로 반영돼요.
              </p>
            ) : (
              <div className="content-check">
                <label>
                  <input
                    type="checkbox"
                    required
                    checked={rights}
                    disabled={busy || plan.blocked}
                    onChange={(e) => {
                      setWarning("");
                      setRights(e.target.checked);
                    }}
                  />
                  <span>
                    {sandbox
                      ? "공개 내용과 게시 권한, 무료 이용 조건을 확인했어요."
                      : "공개 내용과 사진 등 게시 권한을 확인했어요."}
                  </span>
                </label>
                <a href="/terms#content-policy" target="_blank" rel="noopener">
                  게시 기준
                </a>
              </div>
            )}
          </form>
          <div className="gs-bottom" data-final="true">
            <button type="button" disabled={busy || (saving && !pending)} onClick={save}>
              비공개 저장
            </button>
            <button type="submit" form="publish-site" className="gs-next" disabled={disabled}>
              {busy
                ? "처리 중…"
                : saving
                  ? "저장 중…"
                  : useCheckout || plan.blocked
                    ? label
                    : "현재 상태로 공개하기"}
            </button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
