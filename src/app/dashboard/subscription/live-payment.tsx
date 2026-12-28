"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { checkout as request, checkoutApi } from "@/lib/checkout";
import { dateK, monthAfter, POLICY, PRICE, type Summary } from "@/lib/subscription";
import type { Registration } from "@/lib/toss-test";

type View = {
  registered: boolean; version: number; now: number;
  pending: boolean; failed: boolean; orderId: string | null;
};
const amount = PRICE.toLocaleString("ko-KR") + "원";
const checkout = <T,>(action: string, values: object = {}) => request<T>(action, { mode: "live", ...values });

export function LivePayment({ info }: { info: Summary }) {
  const [data, setData] = useState<View>();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [sdk, setSdk] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const loading = useRef<Promise<View> | null>(null);
  useEffect(() => {
    let active = true;
    if (!loading.current) {
      const url = new URL(location.href);
      const result = url.searchParams.get("result");
      if (result) {
        url.searchParams.delete("result");
        window.history.replaceState(window.history.state, "", url.pathname + url.search);
      }
      loading.current = checkout<View>(result === "finish" ? "finish" : "status").then(view => {
        if (result) setMessage(result === "finish" ? "결제카드를 등록했어요. 정기결제를 신청하면 구독이 시작돼요." : "결제카드 등록을 취소했어요.");
        return view;
      });
    }
    loading.current.then(view => { if (active) setData(view); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);

  const trial = info.state === "trial" && !!info.end;
  const restart = !!info.trialAt && (info.state === "expired" || info.state === "cancelled");
  const startWindow = (info.end ?? 0) - 30 * 86400000;
  const canSchedule = trial && !!data && !!info.trialAt && monthAfter(info.trialAt) === info.end &&
    data.now >= startWindow && data.now < info.end!;
  const eligible = (canSchedule || restart) && !info.renew && !data?.pending &&
    info.refund?.status !== "pending" && info.refund?.status !== "approved";
  const registering = data && !data.registered && !info.renew && info.state !== "suspended" && !data.pending;

  async function act(action: "start" | "subscribe" | "remove") {
    if (busy || !data) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const version = data.version;
      if (action === "start") {
        if (!window.TossPayments) throw Error("결제창을 다시 불러와 주세요.");
        const { clientKey, customerKey } = await checkout<Registration>("start", { version });
        if (!clientKey.startsWith("live_ck_")) throw Error("결제카드 등록 설정을 확인해 주세요.");
        const callback = new URL(checkoutApi + "/return", location.origin).href;
        await window.TossPayments(clientKey).payment({ customerKey }).requestBillingAuth({
          method: "CARD", successUrl: callback, failUrl: callback, windowTarget: "self",
        }).catch(() => { throw Error("등록창을 열 수 없어요. 새로고침 후 다시 시도해 주세요."); });
      } else if (action === "remove") {
        setData(await checkout<View>("remove", { version }));
        setAccepted(false);
        setMessage("결제카드 등록을 해제했어요.");
      } else if (eligible && accepted && data.registered) {
        await checkout<View>("subscribe", {
          version, subVersion: info.version, firstChargeAt: restart ? null : info.end,
          monthlyKRW: PRICE, accept: POLICY, recurring: true,
        });
        location.reload();
        return;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "결제 상태를 다시 확인해 주세요.");
      setAccepted(false);
      setData(undefined);
    }
    setBusy(false);
  }

  return (
    <section className="mp-card" aria-busy={busy}>
      <h2>결제수단 및 정기결제</h2>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error} <button className="mp-quiet" onClick={() => location.reload()}>다시 확인</button></p>}
      {!data && !error && <p>결제 상태를 확인하고 있어요…</p>}
      {data && <>
        <p>{data.registered ? "결제카드 등록 완료" : "등록된 결제카드가 없어요."}</p>
        {data.orderId && <p style={{ overflowWrap: "anywhere" }}>주문번호 {data.orderId}</p>}
        {data.pending ? <p role="status">승인 결과를 확인하고 있어요. 다시 결제하지 마세요. <button className="mp-quiet" onClick={() => location.reload()}>새로고침</button></p> :
          data.failed && <p role="alert">최근 결제 또는 갱신에 실패했어요. 정기결제가 중단됐습니다.</p>}
        {info.canStart && <p>편집기에서 처음 공개하면 한 달 동안 무료로 이용할 수 있어요.</p>}
        {trial && !canSchedule && !info.renew && <p>무료 이용 종료 전 30일 이내에 유료 전환을 신청할 수 있어요.
          {data.now < startWindow ? " " + dateK(startWindow) + "부터 신청해 주세요." : " 무료 이용 기한이 변경된 경우에는 만료 후 구독할 수 있어요."}</p>}
        {registering && <>
          <Script src="https://js.tosspayments.com/v2/standard" onReady={() => setSdk(true)}
            onError={() => setError("카드 등록창을 불러오지 못했어요.")} />
          <p>카드 등록은 무료예요. 등록 후 정기결제를 신청하면 매월 {amount}(부가세 포함)이 자동 결제돼요.</p>
          <button className="mp-primary" disabled={!sdk || busy} onClick={() => act("start")}>결제카드 등록</button>
        </>}
        {eligible && data.registered && <>
          <h3>이즈마이페이지 월 구독</h3>
          <p>{restart ? "지금 결제하면 오늘부터 한 달간 이용할 수 있어요. 홈페이지는 편집기에서 직접 다시 공개해 주세요." :
            "오늘은 0원입니다. " + dateK(info.end!) + "에 무료 이용이 끝나고 첫 결제가 진행돼요."}</p>
          <p>등록한 카드로 매월 {amount}(부가세 포함)이 자동 결제돼요. 다음 결제 전 구독 관리에서 해지하면
            {restart ? " 이미 결제한 기간까지 이용할 수 있어요." : " 무료 기간에는 즉시 비공개로 바뀌고 청구되지 않아요. 유료 전환 후에는 결제한 기간까지 이용할 수 있어요."}</p>
          <p><Link className="mp-quiet" href="/terms" target="_blank">이용약관</Link> · <Link className="mp-quiet" href="/service/refunds" target="_blank">해지·환불 규정</Link></p>
          <label style={{ display: "flex", gap: 10, marginBlock: 16 }}>
            <input style={{ width: 20, height: 20, flexShrink: 0 }} type="checkbox" checked={accepted}
              disabled={busy} onChange={e => setAccepted(e.target.checked)} />
            {restart ? "지금부터" : dateK(info.end!) + "부터"} 등록 카드로 매월 {amount} 자동결제에 동의합니다.
          </label>
          <button className="mp-primary" disabled={busy || !accepted} onClick={() => act("subscribe")}>
            {busy ? "처리 중…" : restart ? amount + " 결제하고 정기구독 시작" : "무료 기간 종료 후 유료 전환 예약"}
          </button>
        </>}
        {data.registered && !info.renew && !data.pending && (
          <button className="mp-quiet" disabled={busy} onClick={() => {
            if (window.confirm("등록한 결제 카드를 해제할까요?")) void act("remove");
          }}>결제카드 등록 해제</button>
        )}
      </>}
    </section>
  );
}
