"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CreditCard, LockKeyhole, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { subscriptionOffer } from "@/lib/checkout-state";
import {
  loadBillingSdk,
  readCheckout,
  prepareCardRegistration,
  confirmSubscription,
  type CheckoutStatus,
  type CheckoutRequest,
} from "@/lib/checkout-flow";
import { PRICE, type Summary } from "@/lib/subscription";
import "./checkout-dialog.css";

const amount = PRICE.toLocaleString("ko-KR") + "원";
const failure = (e: unknown) => (e instanceof Error ? e.message : "결제 상태를 확인하지 못했어요.");

// A mobile browser can restore the page without completing the SDK promise
// when someone navigates back from card authentication. Resume with a read,
// never by resending the registration.
async function authenticateCard(open: () => Promise<void>) {
  const back = new AbortController();
  const restored = new Promise<void>((resolve) => {
    window.addEventListener(
      "pageshow",
      (event) => {
        if (event.persisted) resolve();
      },
      { signal: back.signal },
    );
  });
  try {
    await Promise.race([open(), restored]);
  } finally {
    back.abort();
  }
}

// The provider owns focus while its secure card window is open. A second
// Radix focus trap or a pointer lock on body would block the desktop SDK.
function Authenticating() {
  useLayoutEffect(() => {
    const surface = document.querySelector<HTMLElement>(".studio, .manager-frame");
    if (!surface) return;
    const before = surface.inert;
    surface.inert = true;
    return () => {
      surface.inert = before;
    };
  }, []);
  return createPortal(
    <div className="checkout-auth" role="status">
      <div>
        <LockKeyhole size={20} aria-hidden /> 카드 인증을 진행해 주세요.
      </div>
    </div>,
    document.body,
  );
}

export function CheckoutDialog({
  request,
  close,
  complete,
  publishTest,
}: {
  request: CheckoutRequest;
  close: (changed: boolean) => void;
  complete: (info: Summary) => void;
  publishTest?: (version: number) => Promise<void>;
}) {
  const manage = !!request.management;
  const [data, setData] = useState<CheckoutStatus>();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(request.result === "finish");
  const [auth, setAuth] = useState(false);
  const [sdk, setSdk] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState(
    request.result === "cancel" ? "결제카드 등록을 취소했어요. 구독은 시작되지 않았어요." : "",
  );
  const initial = useRef<Promise<CheckoutStatus> | null>(null);
  const pending = useRef(false);
  const needsRefresh = useRef(!!request.result);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    // Redeem a one-time authentication at most once, including in StrictMode.
    initial.current ??= readCheckout(request, request.result === "finish");
    initial.current
      .then((next) => {
        if (active) setData(next);
      })
      .catch((e) => {
        if (active) setError(failure(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [request]);

  useEffect(() => {
    if (data?.type === "active") complete(data.info);
  }, [data, complete]);

  const state = data?.type === "active" ? undefined : data;
  const test = request.mode === "test";
  const offer = state?.type === "live" ? subscriptionOffer(state.info, state.view) : undefined;
  const registered = state?.view.registered;
  const waiting = state?.type === "live" && state.view.pending;
  const failed = state?.type === "live" && state.view.failed;
  const available =
    state?.type === "test"
      ? !registered || ["ready", "failed", "refunded"].includes(state.view.stage)
      : !!offer?.enrollment;
  const canPay = state && available && !waiting && !error;
  const enabled = canPay && accepted && (registered || sdk) && !busy;
  useEffect(() => {
    if (!canPay || registered || sdk) return;
    let active = true;
    loadBillingSdk()
      .then(() => {
        if (active) setSdk(true);
      })
      .catch((e) => {
        if (active) setError(failure(e));
      });
    return () => {
      active = false;
    };
  }, [canPay, registered, sdk]);

  const charge = offer?.restart ? amount : "0원";
  const label = !registered
    ? test
      ? "테스트 카드 등록"
      : offer?.restart
        ? "카드 등록 후 " + amount + " 결제"
        : "카드 등록하고 구독하기"
    : test
      ? "테스트 카드로 공개하기"
      : offer?.first
        ? "첫 달 무료로 구독하기"
        : offer?.canSchedule
          ? "정기구독 신청"
          : amount + " 결제하고 구독하기";

  async function perform(confirm: boolean) {
    if (busy || pending.current || (confirm && (!enabled || !state))) return;
    pending.current = true;
    if (confirm) needsRefresh.current = true;
    setBusy(true);
    setNote("");
    setError("");
    setAccepted(false);
    try {
      if (!confirm || !state) {
        setData(await readCheckout(request));
      } else if (!state.view.registered) {
        const open = await prepareCardRegistration(request, state);
        setAuth(true);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        try {
          await authenticateCard(open);
          // Only the server can confirm an active subscription.
          setNote("카드 인증을 마쳤다면 결제 상태를 확인해 주세요.");
        } catch (e) {
          const cancelled = e && typeof e === "object" && "code" in e && String(e.code).includes("CANCEL");
          throw Error(
            cancelled
              ? "결제카드 등록을 취소했어요."
              : "카드 인증을 마치지 못했어요. 결제 상태를 다시 확인해 주세요.",
          );
        }
        setData(undefined);
      } else if (state.type === "test") {
        if (request.management || !publishTest) throw Error("카드 상태를 다시 확인해 주세요.");
        await publishTest(state.view.version);
      } else {
        setData(await confirmSubscription(request, state.info, state.view));
      }
    } catch (e) {
      // Reconcile ambiguous errors with a read. Never replay a charge or finish.
      setError(failure(e));
      setData(undefined);
    } finally {
      pending.current = false;
      setAuth(false);
      setBusy(false);
      body.current?.scrollTo({ top: 0 });
    }
  }

  if (auth) return <Authenticating />;
  const retry = !!error || waiting || (!!note && !state) || !!(state && !available);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close(needsRefresh.current);
      }}
    >
      <DialogContent
        className="checkout-dialog"
        aria-busy={busy}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector("h2")?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header>
          <CreditCard size={23} aria-hidden />
          <div>
            <DialogTitle tabIndex={-1}>
              {manage && !registered
                ? test
                  ? "테스트 카드 등록"
                  : "결제카드 등록"
                : test
                  ? "테스트 카드 결제"
                  : "구독 결제"}
            </DialogTitle>
            <DialogDescription>
              {test
                ? "실제 청구는 없어요."
                : manage
                  ? registered
                    ? "정기결제 조건을 확인해 주세요."
                    : "카드 인증이 끝나면 정기구독이 시작돼요."
                  : "초안을 저장했어요. 구독 후 공개를 마칠 수 있어요."}
            </DialogDescription>
          </div>
        </header>
        <div className="checkout-body" ref={body}>
          {note && (
            <p role="status" className="checkout-note">
              {note}
            </p>
          )}
          {error && (
            <p role="alert" className="checkout-error">
              {error}
            </p>
          )}
          {!state && !error && !note && (
            <p role="status">
              {request.result === "finish"
                ? "카드 등록 결과를 확인하고 있어요…"
                : "구독 상태를 확인하고 있어요…"}
            </p>
          )}
          {waiting && (
            <p role="status" className="checkout-note">
              승인 결과를 확인하고 있어요. 다시 결제하지 말고 결제 상태를 확인해 주세요.
            </p>
          )}
          {failed && (
            <p role="alert" className="checkout-error">
              최근 결제 또는 갱신에 실패했어요. 다시 신청하기 전에 결제 수단을 확인해 주세요.
            </p>
          )}
          {state && !available && !waiting && (
            <p role="status">구독 상태가 바뀌어 지금은 결제할 수 없어요.</p>
          )}
          {canPay && (
            <>
              <section className="checkout-order" aria-label="결제 금액">
                <div>
                  <b>{test ? "카드 등록 테스트" : offer?.first ? "첫 1개월(30일) 무료" : "월 정기구독"}</b>
                  <span>
                    오늘 결제 <strong>{charge}</strong>
                  </span>
                </div>
                {offer && (
                  <dl>
                    <div>
                      <dt>첫 결제일</dt>
                      <dd>{offer.chargeLabel}</dd>
                    </div>
                    <div>
                      <dt>매월 결제</dt>
                      <dd>
                        {amount} <small>부가세 포함</small>
                      </dd>
                    </div>
                  </dl>
                )}
                <p>
                  <LockKeyhole size={15} aria-hidden />
                  {registered ? "등록된 카드로 결제" : "토스페이먼츠에서 카드 등록"}
                </p>
              </section>
              {test ? (
                <p>
                  {manage ? (
                    "테스트 카드만 등록해요. 홈페이지 공개와 결제 체험은 별도로 진행할 수 있어요."
                  ) : (
                    <>
                      첫 30일은 무료예요. 이후 {amount}의 테스트 승인을 한 번 요청해요. 실제로 결제되지
                      않아요.
                    </>
                  )}
                </p>
              ) : (
                <>
                  <p>
                    {offer?.first
                      ? "구독을 시작하면 홈페이지를 공개하지 않아도 무료 기간이 끝난 뒤 매월 자동 결제돼요. 무료 기간에 해지하면 청구 없이 바로 비공개로 바뀌어요."
                      : offer?.canSchedule
                        ? "무료 이용이 끝나는 날부터 매월 자동 결제돼요. 그 전에 해지하면 청구 없이 바로 비공개로 바뀌어요."
                        : "첫 달 무료 혜택을 이미 사용했어요. 오늘 결제 후 한 달마다 자동 결제돼요."}
                  </p>
                  <p>
                    다음 결제 전 구독 관리에서 해지할 수 있어요. 유료 이용 중에는 해지해도 결제한 기간까지
                    이용할 수 있어요.
                  </p>
                </>
              )}
              {!registered && (
                <p className="checkout-auth-hint">
                  카드 정보는 토스페이먼츠의 보안 창에서 입력해요. 휴대폰에서는 인증 화면으로 잠시 이동할 수
                  있어요.
                </p>
              )}
              <div className="checkout-rules">
                <a href="/terms" target="_blank" rel="noopener">
                  이용약관
                </a>
                <a href="/service/refunds" target="_blank" rel="noopener">
                  해지·환불 규정
                </a>
              </div>
            </>
          )}
          {retry && (
            <button
              type="button"
              className="checkout-recheck"
              disabled={busy}
              onClick={() => void perform(false)}
            >
              <RefreshCw size={16} />
              결제 상태 다시 확인
            </button>
          )}
        </div>
        <footer>
          {canPay && (
            <label>
              <input
                type="checkbox"
                checked={accepted}
                disabled={busy}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              {test
                ? manage
                  ? "테스트 카드 등록에 동의합니다."
                  : "테스트 카드 등록과 무료 이용 조건을 확인했어요."
                : (offer?.first
                    ? "첫 30일 무료 후"
                    : offer?.canSchedule
                      ? offer.chargeLabel + "부터"
                      : "오늘부터") +
                  " 매월 " +
                  amount +
                  " 자동 결제에 동의합니다."}
            </label>
          )}
          <div>
            <button type="button" disabled={busy} onClick={() => close(needsRefresh.current)}>
              {manage ? "구독 관리로" : "최종 확인으로"}
            </button>
            {canPay && (
              <button
                type="button"
                className="checkout-pay"
                disabled={!enabled}
                onClick={() => void perform(true)}
              >
                {busy ? "처리 중…" : !registered && !sdk ? "결제창 준비 중…" : label}
              </button>
            )}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
