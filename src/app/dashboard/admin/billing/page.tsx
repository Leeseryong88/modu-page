"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock3, CreditCard, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { SiteHeader } from "@/components/site-header";
import { api } from "@/lib/api-client";
import { PRICE } from "@/lib/subscription";
import type { TestStage, TestAction, TestView, Registration } from "@/lib/toss-test";
import "./billing.css";

declare global {
  interface Window {
    TossPayments?: (key: string) => {
      payment(options: { customerKey: string }): {
        requestBillingAuth(options: {
          method: "CARD";
          successUrl: string;
          failUrl: string;
          windowTarget: "self";
        }): Promise<void>;
      };
    };
  }
}
const labels: Record<TestStage, string> = {
  empty: "카드를 등록해 주세요",
  registering: "카드 등록 대기",
  ready: "테스트 카드 등록 완료",
  scheduled: "승인 예약 중",
  charging: "승인 요청 중",
  paid: "테스트 승인 완료",
  refunding: "승인 취소 중",
  refunded: "전액 취소 완료",
  failed: "승인 실패",
  unknown: "주문 확인 필요",
  removing: "등록 해제 중",
};
const price = PRICE.toLocaleString("ko-KR") + "원";
const when = (date: number | null) =>
  date
    ? new Date(date).toLocaleString("ko-KR", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "Asia/Seoul",
        hour12: false,
      })
    : "아직 실행 전";
const request = <T = TestView,>(action: string, version?: number) =>
  api<T>("/api/admin/toss-test", {
    method: "POST",
    body: JSON.stringify({ action, version }),
  });
const message = (e: unknown) => (e instanceof Error ? e.message : "다시 시도해 주세요.");

function TestPanel() {
  const [info, setInfo] = useState<TestView>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sdk, setSdk] = useState<"loading" | "ready" | "failed">("loading");
  const initial = useRef<Promise<TestView> | null>(null);
  const stage = info?.stage;
  useEffect(() => {
    let active = true;
    if (!initial.current) {
      const result = new URLSearchParams(location.search).get("result");
      if (result) window.history.replaceState(window.history.state, "", location.pathname);
      initial.current = request(result === "finish" ? "finish" : "status").then((data) => {
        if (result === "cancel") setNotice("카드 등록을 완료하지 않았어요. 다시 시작할 수 있어요.");
        return data;
      });
    }
    initial.current
      .then((data) => {
        if (active) setInfo(data);
      })
      .catch((e) => {
        if (active) setError(message(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (busy || !stage || !["scheduled", "charging", "refunding", "removing"].includes(stage)) return;
    let active = true;
    const timer = setInterval(() => {
      if (!document.hidden)
        request("status")
          .then((data) => {
            if (active) setInfo(data);
          })
          .catch(() => {
            if (active) setError("상태를 새로 읽지 못했어요. 새로고침을 눌러 주세요.");
          });
    }, 12000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [busy, stage]);

  async function run(action: TestAction | "status" | "start" | "probe") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "start") {
        if (!window.TossPayments)
          throw new Error("카드 등록창을 불러오지 못했어요. 페이지를 다시 열어 주세요.");
        const { clientKey, customerKey } = await request<Registration>("start", info?.version);
        if (!clientKey.startsWith("test_ck_")) throw new Error("테스트 키를 확인해 주세요.");
        const url = location.origin + "/api/admin/toss-test/return";
        const payment = window.TossPayments(clientKey).payment({ customerKey });
        try {
          await payment.requestBillingAuth({
            method: "CARD",
            successUrl: url,
            failUrl: url,
            windowTarget: "self",
          });
        } catch {
          throw new Error("테스트 카드 등록이 중단됐어요. 다시 시도해 주세요.");
        }
        return;
      }
      setInfo(await request(action, action === "status" || action === "probe" ? undefined : info?.version));
      if (action === "probe") setNotice("토스 테스트 API 인증을 확인했어요. 주문 조회만 실행했어요.");
      if (action === "remove") setNotice("등록한 테스트 결제수단을 해제했어요.");
      if (action === "stop") setNotice("예약을 취소했어요. 승인 요청은 보내지 않아요.");
    } catch (e) {
      setError(message(e));
      if (action !== "status")
        await request("status")
          .then(setInfo)
          .catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const available = stage === "ready" || stage === "failed" || stage === "refunded";
  return (
    <>
      <Script
        src="https://js.tosspayments.com/v2/standard"
        onReady={() => setSdk("ready")}
        onError={() => setSdk("failed")}
      />
      <div className="tb-title">
        <Link href="/dashboard/admin">
          <ArrowLeft size={17} />
          운영 관리
        </Link>
        <button onClick={() => run("status")} disabled={busy}>
          <RefreshCw size={16} /> 새로고침
        </button>
      </div>
      <h1>토스 결제 테스트</h1>
      <p>관리자 전용 테스트입니다. 실제 청구, 회원 구독, 홈페이지 공개 상태에는 영향이 없어요.</p>
      <section className="tb-box" aria-busy={busy}>
        <div className="tb-title">
          <h2>{stage ? labels[stage] : busy ? "설정 확인 중…" : "연결 확인 필요"}</h2>
          <span>TEST</span>
        </div>
        <p>카드 등록은 0원이에요. 첫 달 무료 기간을 기다리지 않고 월 구독료 한 번을 시험할 수 있어요.</p>
        {info && (
          <>
            <dl>
              <div>
                <dt>테스트 승인 금액</dt>
                <dd>{price}</dd>
              </div>
              <div>
                <dt>결제수단</dt>
                <dd>{info.registered ? "등록됨" : "미등록"}</dd>
              </div>
              {info.orderId && (
                <div>
                  <dt>주문번호</dt>
                  <dd>{info.orderId}</dd>
                </div>
              )}
              {info.updated && (
                <div>
                  <dt>최근 변경</dt>
                  <dd>{when(info.updated)}</dd>
                </div>
              )}
              {info.due && (
                <div>
                  <dt>승인 예정</dt>
                  <dd>{when(info.due)} 이후 1회</dd>
                </div>
              )}
            </dl>
            {stage === "unknown" && (
              <p>중복을 막기 위해 재승인을 멈췄어요. 아래에서 기존 주문을 다시 조회하세요.</p>
            )}
            {stage === "scheduled" && (
              <p>페이지를 닫아도 다음 예약 실행에서 한 번만 승인해요. 자동 갱신은 없어요.</p>
            )}
            {stage === "paid" && <p>테스트 승인 내역을 확인하고 전액 취소할 수 있어요.</p>}
            <div className="tb-actions">
              {!info.registered && (
                <button disabled={busy || sdk !== "ready"} onClick={() => run("start")}>
                  <CreditCard size={18} /> 테스트 카드 등록
                </button>
              )}
              {available && (
                <>
                  <button disabled={busy} onClick={() => run("charge")}>
                    지금 {price} 테스트 승인
                  </button>
                  <button disabled={busy} onClick={() => run("schedule")}>
                    <Clock3 size={17} /> 다음 실행에 1회 예약
                  </button>
                  <button disabled={busy} onClick={() => run("remove")}>
                    카드 등록 해제
                  </button>
                </>
              )}
              {stage === "scheduled" && (
                <button disabled={busy} onClick={() => run("stop")}>
                  예약 취소
                </button>
              )}
              {stage === "paid" && (
                <button disabled={busy} onClick={() => run("refund")}>
                  테스트 승인 전액 취소
                </button>
              )}
              {(stage === "unknown" || stage === "paid") && (
                <button disabled={busy} onClick={() => run("check")}>
                  토스 주문 조회
                </button>
              )}
            </div>
          </>
        )}
        {busy && <p role="status">처리 중이에요…</p>}
        {sdk === "failed" && <p role="alert">토스 카드 등록창을 불러오지 못했어요. 새로고침해 주세요.</p>}
        {notice && <p role="status">{notice}</p>}
        {(error || info?.error) && (
          <p role="alert">{error || "처리 결과를 확인해 주세요. (" + info?.error + ")"}</p>
        )}
      </section>
      <section className="tb-health">
        <h2>연결 상태</h2>
        <p>Vercel Cron · 5분 간격 · 한국 시간</p>
        <p>마지막 실행 {info ? when(info.cronAt) : "확인 중"}</p>
        <button disabled={busy || !info} onClick={() => run("probe")}>
          토스 API 연결 확인
        </button>
      </section>
    </>
  );
}
export default function TestPage() {
  const { user, admin } = useAuth();
  return (
    <>
      <SiteHeader />
      <main className="toss-lab" id="main">
        {admin ? <TestPanel key={user?.uid} /> : <p role="alert">관리자만 사용할 수 있어요.</p>}
      </main>
    </>
  );
}
