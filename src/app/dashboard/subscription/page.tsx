"use client";
import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/components/auth-provider";
import { CheckoutDialog } from "@/components/checkout-dialog";
import { checkoutRevision } from "@/lib/publication";
import type { ManagementCheckout } from "@/lib/checkout-flow";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { dateK, labels, formatKRW, MONTHLY_PRICE, type Summary } from "@/lib/subscription";
import { ManagementFrame } from "@/components/management-frame";
import { PaymentMethod } from "./payment-method";
import { LivePayment } from "./live-payment";

export default function SubscriptionPage() {
  const { user } = useAuth();
  return user && <Subscription key={user.uid} owner={user.uid} />;
}

function Subscription({ owner }: { owner: string }) {
  const [revision] = useState(() => checkoutRevision(new URLSearchParams(location.search).get("publish")));
  const [entry, setEntry] = useState<ManagementCheckout["result"] | "open">(() => {
    const result = new URLSearchParams(location.search).get("result");
    return result === "finish" || result === "cancel" ? result : undefined;
  });
  const [generation, refreshPayment] = useState(0);
  const trigger = useRef<HTMLElement | null>(null);
  const [data, setData] = useState<Summary>(),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false);
  const [action, setAction] = useState<"refund" | "cancel" | null>(null),
    [note, setNote] = useState(""),
    [status, setStatus] = useState("");
  useEffect(() => {
    let live = true;
    api<Summary>("/api/subscription", undefined, owner)
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [owner]);
  useEffect(() => {
    if (!data || !entry || entry === "open") return;
    const url = new URL(location.href);
    url.searchParams.delete("result");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [entry, data]);

  function openRegistration() {
    if (pending || action || entry) return;
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError("");
    setStatus("");
    setEntry("open");
  }
  function closeRegistration(changed: boolean) {
    setEntry(undefined);
    // Starting card authentication can advance the server's card version,
    // including when the user closes the provider's window.
    if (changed) refreshPayment((n) => n + 1);
    requestAnimationFrame(() => {
      const fallback = document.querySelector<HTMLElement>(".mp-manage h1");
      const focus = trigger.current?.isConnected
        ? trigger.current
        : document.querySelector<HTMLElement>("[data-payment] .mp-primary");
      (focus ?? fallback)?.focus({ preventScroll: true });
    });
  }
  function registered(info: Summary) {
    if (revision && info.liveBilling && info.renew) {
      location.replace("/dashboard/editor?step=5&returned=" + revision);
      return;
    }
    setData(info);
    setStatus(
      info.liveBilling ? "정기구독을 확인했어요." : "테스트 카드를 등록했어요. 실제 요금은 청구되지 않아요.",
    );
    setEntry(undefined);
    refreshPayment((n) => n + 1);
    requestAnimationFrame(() => {
      const message = document.querySelector<HTMLElement>(".mp-manage .mp-info[role=status]");
      message?.focus();
    });
  }

  const paid = data?.plan === "paid";
  async function run() {
    if (!data || pending || !action) return;
    setPending(true);
    setError("");
    setStatus("");
    try {
      setData(
        await api<Summary>(
          "/api/subscription",
          {
            method: "POST",
            body: JSON.stringify({ action, version: data.version, note: action === "refund" ? note : "" }),
          },
          owner,
        ),
      );
      setStatus(
        action === "refund"
          ? "환불을 신청했어요. 다음 결제는 중단됐어요."
          : paid
            ? "다음 정기결제를 취소했어요. " + (data.end ? dateK(data.end) + "까지 이용할 수 있어요." : "")
            : "해지가 접수되어 무료 이용과 홈페이지 공개가 즉시 중단됐어요. 자동결제도 취소됐어요.",
      );
      setAction(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <ManagementFrame current="subscription" className="mp-plan mp-manage">
      <h1 tabIndex={-1}>구독 관리</h1>
      {error && (
        <p role="alert">
          {error} <button onClick={() => location.reload()}>다시 확인</button>
        </p>
      )}
      {status && (
        <p role="status" className="mp-info" tabIndex={-1}>
          {status}
        </p>
      )}
      {!data && !error && <p role="status">구독 정보를 확인하고 있어요…</p>}
      {data && (
        <>
          <section className="mp-card">
            <div className="mp-flex">
              <h2>{labels[data.state]}</h2>
              <span>{data.live ? "공개 중" : "비공개"}</span>
            </div>
            <p>
              {data.canStart
                ? data.liveBilling
                  ? "홈페이지를 공개하려면 구독이 필요해요. 정기결제에 동의하고 결제카드를 등록하면 바로 구독이 시작돼요. 첫 30일은 무료예요."
                  : data.sandboxTrial
                    ? "편집기에서 첫 공개를 완료하면 한 달 무료 구독이 시작돼요."
                    : "현재 결제 연결을 사용할 수 없어요. 잠시 후 다시 시도해 주세요."
                : data.state === "legacy"
                  ? "기존 공개는 유지돼요. 비공개 전환 후 다시 공개하려면 구독이 필요해요."
                  : data.state === "suspended"
                    ? "고객센터에 문의해 주세요."
                    : data.state === "trial"
                      ? data.renew
                        ? `무료 기간이 끝나면 공개 여부와 관계없이 등록 카드로 매월 ${MONTHLY_PRICE}을 결제해요.`
                        : "유료 전환에 동의하지 않으면 무료 기간 만료 시 청구 없이 비공개로 바뀌어요."
                      : data.state === "paid"
                        ? data.renew
                          ? `다음 결제 예정 금액은 ${MONTHLY_PRICE}이에요.`
                          : "정기결제가 취소됐어요. 결제한 기간까지 공개할 수 있고, 이용 종료 시 비공개로 바뀌어요."
                        : data.state === "support"
                          ? "지원 기간 동안 별도 결제 없이 공개할 수 있어요."
                          : "미리보기와 초안 편집은 무료예요. 다시 공개하려면 구독해 주세요."}
            </p>
            {data.start && data.end && (
              <dl>
                <dt>이용 시작</dt>
                <dd>{dateK(data.start)}</dd>
                <dt>{data.renew ? "다음 결제" : "이용 종료"}</dt>
                <dd>{dateK(data.end)}</dd>
                <dt>정기결제</dt>
                <dd>{data.renew ? `매월 ${MONTHLY_PRICE}` : "없음"}</dd>
              </dl>
            )}
            {paid && data.start && data.paidAmount !== undefined && (
              <p>해당 회차 결제액 · {formatKRW(data.paidAmount)} (부가세 포함)</p>
            )}
            <div className="mp-actions">
              <Link className="mp-primary" href="/dashboard/editor">
                {data.renew && !data.live && data.state === "trial"
                  ? "편집기에서 홈페이지 공개하기"
                  : "편집기 열기"}
              </Link>
              {!action && (data.renew || data.state === "trial" || data.state === "support") && (
                <button className="mp-quiet" onClick={() => setAction("cancel")}>
                  {data.renew ? "정기결제 취소" : "구독 해지"}
                </button>
              )}
              {!action && data.estimate !== undefined && (
                <button className="mp-quiet" onClick={() => setAction("refund")}>
                  환불 신청
                </button>
              )}
            </div>
            {action && (
              <section className="mp-info">
                <h3>
                  {action === "refund"
                    ? "환불을 신청할까요?"
                    : paid
                      ? "다음 정기결제를 취소할까요?"
                      : "무료 이용을 종료하고 즉시 비공개로 바꿀까요?"}
                </h3>
                {action === "refund" ? (
                  <>
                    <p>
                      예상 환불액 {data.estimate?.toLocaleString("ko-KR")}원 · 신청 시각을 기준으로 확정해요.
                      다음 결제는 즉시 중단되고 승인 시 비공개로 바뀝니다.
                    </p>
                    <textarea
                      aria-label="환불 요청 내용"
                      maxLength={300}
                      value={note}
                      placeholder="카드 정보 없이 요청 내용을 적어 주세요."
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </>
                ) : (
                  <p>
                    {paid
                      ? (data.end ? dateK(data.end) + "까지 " : "결제한 기간까지 ") +
                        "홈페이지를 공개할 수 있어요. 다음 결제는 진행되지 않으며, 이미 결제한 금액의 환불은 별도로 신청할 수 있어요."
                      : "취소를 접수하면 즉시 홈페이지 공개와 무료 이용이 종료돼요. 요금은 청구되지 않고 글과 사진은 초안으로 남아요. 남은 무료 기간은 다시 받을 수 없어요."}
                  </p>
                )}
                <div className="mp-actions">
                  <button
                    className="mp-primary"
                    disabled={pending || (action === "refund" && !note.trim())}
                    onClick={run}
                  >
                    {pending
                      ? "처리 중…"
                      : action === "refund"
                        ? "환불 신청 확정"
                        : paid
                          ? "다음 정기결제 취소 확정"
                          : "즉시 해지하고 비공개"}
                  </button>
                  <button className="mp-quiet" disabled={pending} onClick={() => setAction(null)}>
                    돌아가기
                  </button>
                </div>
              </section>
            )}
          </section>
          {(data.liveBilling || data.checkout) && (
            <div data-payment="" key={data.version + "-" + generation}>
              {data.liveBilling ? (
                <LivePayment
                  owner={owner}
                  info={data}
                  fromEditor={!!revision}
                  open={openRegistration}
                  disabled={!!action || pending}
                />
              ) : (
                <PaymentMethod
                  owner={owner}
                  open={openRegistration}
                  disabled={!!action || pending || data.state === "suspended"}
                />
              )}
            </div>
          )}
          {entry && (data.liveBilling || data.checkout) && (
            <CheckoutDialog
              request={{
                management: true,
                owner,
                mode: data.liveBilling ? "live" : "test",
                publish: revision,
                result: entry === "open" ? undefined : entry,
              }}
              close={closeRegistration}
              complete={registered}
            />
          )}
          {data.refund && (
            <section className="mp-card">
              <h2>
                환불 ·{" "}
                {
                  {
                    pending: "검토 중",
                    approved: "승인, 지급 대기",
                    rejected: "반려",
                    settled: "지급 확인",
                  }[data.refund.status]
                }
              </h2>
              <p>
                {dateK(data.refund.requested)} 신청 · {data.refund.amount.toLocaleString()}원
              </p>
              <p>{data.refund.answer}</p>
            </section>
          )}
          <aside className="mp-copy">
            <Link href="/service/pricing">요금제</Link> · <Link href="/service/refunds">해지·환불 규정</Link>{" "}
            · <a href="mailto:airiska2025@gmail.com">환불·계정 문의</a>
            {data.agreedAt && <p>회원 약관 동의 · {dateK(data.agreedAt)}</p>}
          </aside>
        </>
      )}
    </ManagementFrame>
  );
}
