"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { checkout } from "@/lib/checkout";
import { dateK, type Summary } from "@/lib/subscription";
import { subscriptionOffer, type LiveView } from "@/lib/checkout-state";

export function LivePayment({
  info,
  owner,
  fromEditor,
  open,
  disabled,
}: {
  info: Summary;
  owner: string;
  fromEditor: boolean;
  open: () => void;
  disabled: boolean;
}) {
  const section = useRef<HTMLElement>(null);
  const [data, setData] = useState<LiveView>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (fromEditor) section.current?.scrollIntoView({ block: "start" });
  }, [fromEditor]);

  useEffect(() => {
    let active = true;
    checkout<LiveView>("status", { mode: "live" }, owner)
      .then((view) => {
        if (active) setData(view);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [owner]);

  async function remove() {
    if (!data || busy || disabled || !window.confirm("등록한 결제 카드를 해제할까요?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setData(await checkout<LiveView>("remove", { mode: "live", version: data.version }, owner));
      setMessage("결제카드 등록을 해제했어요.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "결제 상태를 다시 확인해 주세요.");
      setData(undefined);
    } finally {
      setBusy(false);
    }
  }
  const { first, trial, restart, startWindow, canSchedule, eligible } = subscriptionOffer(info, data);
  return (
    <section className="mp-card" aria-busy={busy} ref={section} style={{ scrollMarginBlockStart: 84 }}>
      <h2>결제수단 및 정기결제</h2>
      {fromEditor && (
        <p>
          초안을 저장했어요. 구독을 마치면 편집기에서 공개할 수 있어요.{" "}
          <Link className="mp-quiet" href="/dashboard/editor?step=5">
            편집기로 돌아가기
          </Link>
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="mp-quiet" onClick={() => location.reload()}>
            다시 확인
          </button>
        </p>
      )}
      {!data && !error && <p role="status">결제 상태를 확인하고 있어요…</p>}
      {data && (
        <>
          <p>{data.registered ? "결제카드 등록 완료" : "등록된 결제카드가 없어요."}</p>
          {data.orderId && <p style={{ overflowWrap: "anywhere" }}>주문번호 {data.orderId}</p>}
          {data.pending ? (
            <p role="status">
              승인 결과를 확인하고 있어요. 다시 결제하지 마세요.{" "}
              <button className="mp-quiet" onClick={() => location.reload()}>
                새로고침
              </button>
            </p>
          ) : (
            data.failed && <p role="alert">최근 결제 또는 갱신에 실패했어요. 정기결제가 중단됐습니다.</p>
          )}
          {trial && !canSchedule && !info.renew && (
            <p>
              무료 이용 종료 전 30일 이내에 유료 전환을 신청할 수 있어요.
              {data.now < startWindow
                ? " " + dateK(startWindow) + "부터 신청해 주세요."
                : " 무료 이용 기한이 변경된 경우에는 만료 후 구독할 수 있어요."}
            </p>
          )}
          {!info.renew && !data.pending && (
            <div className="mp-actions">
              {eligible && (
                <button type="button" className="mp-primary" disabled={disabled || busy} onClick={open}>
                  {!data.registered
                    ? "결제카드 등록"
                    : first
                      ? "무료로 정기구독 시작"
                      : restart
                        ? "다시 구독하기"
                        : "정기구독 신청"}
                </button>
              )}
              {data.registered && (
                <button className="mp-quiet" type="button" disabled={disabled || busy} onClick={remove}>
                  결제카드 등록 해제
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
