"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { checkout as request, checkoutApi } from "@/lib/checkout";
import { checkoutRevision } from "@/lib/publication";
import { dateK, firstChargeDay, FREE_PERIOD, monthAfter, POLICY, PRICE, type Summary } from "@/lib/subscription";
import type { Registration } from "@/lib/toss-test";

type View = {
  registered: boolean; version: number; now: number;
  pending: boolean; failed: boolean; orderId: string | null;
};
const amount = PRICE.toLocaleString("ko-KR") + "원";
const checkout = <T,>(action: string, values: object = {}) => request<T>(action, { mode: "live", ...values });

export function LivePayment({ info }: { info: Summary }) {
  const [revision] = useState(() => checkoutRevision(new URLSearchParams(location.search).get("publish")));
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (revision) section.current?.scrollIntoView({ block: "start" });
  }, [revision]);

  const afterSubscription = useCallback((view: View) => {
    // Return only after the server has resolved registration or payment.
    // Never interpret a provider redirect alone as consent or publish access.
    if (revision && !view.pending && !view.failed && view.registered) {
      location.replace("/dashboard/editor?step=5&returned=" + revision);
    } else location.reload();
  }, [revision]);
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
        if (result === "finish") afterSubscription(view);
        else if (result) setMessage("결제카드 등록을 취소했어요. 구독은 시작되지 않았어요.");
        return view;
      });
    }
    loading.current.then(view => { if (active) setData(view); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [afterSubscription]);

  const first = info.canStart;
  const trial = info.state === "trial" && !!info.end;
  const restart = !!info.trialAt && (info.state === "expired" || info.state === "cancelled");
  const startWindow = (info.end ?? 0) - FREE_PERIOD;
  const canSchedule = trial && !!data && !!info.trialAt && monthAfter(info.trialAt) === info.end &&
    data.now >= startWindow && data.now < info.end!;
  const eligible = (first || canSchedule || restart) && !info.renew && !data?.pending &&
    info.refund?.status !== "pending" && info.refund?.status !== "approved";
  const registering = data && !data.registered && eligible;
  const firstDate = data && first ? firstChargeDay(data.now) : undefined;
  const chargeLabel = firstDate
    ? new Date(firstDate + "T00:00:00+09:00").toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "long" })
    : restart ? "오늘" : info.end ? dateK(info.end) : "";

  async function act(action: "start" | "subscribe" | "remove") {
    if (busy || !data || (action !== "remove" && (!eligible || !accepted))) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const version = data.version;
      const enrollment = {
        version, subVersion: info.version, firstChargeAt: firstDate ?? (restart ? null : info.end),
        monthlyKRW: PRICE, accept: POLICY, recurring: true,
      };
      if (action === "start") {
        if (!window.TossPayments) throw Error("결제창을 다시 불러와 주세요.");
        const { clientKey, customerKey } = await checkout<Registration>("start", enrollment);
        if (!clientKey.startsWith("live_ck_")) throw Error("결제카드 등록 설정을 확인해 주세요.");
        const url = new URL(checkoutApi + "/return", location.origin);
        if (revision) url.searchParams.set("publish", revision);
        const callback = url.href;
        await window.TossPayments(clientKey).payment({ customerKey }).requestBillingAuth({
          method: "CARD", successUrl: callback, failUrl: callback, windowTarget: "self",
        }).catch(() => { throw Error("등록창을 열 수 없어요. 새로고침 후 다시 시도해 주세요."); });
      } else if (action === "remove") {
        setData(await checkout<View>("remove", { version }));
        setAccepted(false);
        setMessage("결제카드 등록을 해제했어요.");
      } else if (eligible && accepted && data.registered) {
        afterSubscription(await checkout<View>("subscribe", enrollment));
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
    <section className="mp-card" aria-busy={busy} ref={section} style={{scrollMarginBlockStart:84}}>
      <h2>결제수단 및 정기결제</h2>
      {revision && <p>초안을 저장했어요. 구독이 완료되면 편집기에서 공개를 마칠 수 있어요.{" "}
        <Link className="mp-quiet" href="/dashboard/editor?step=5">편집기로 돌아가기</Link>
      </p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error} <button className="mp-quiet" onClick={() => location.reload()}>다시 확인</button></p>}
      {!data && !error && <p>결제 상태를 확인하고 있어요…</p>}
      {data && <>
        <p>{data.registered ? "결제카드 등록 완료" : "등록된 결제카드가 없어요."}</p>
        {data.orderId && <p style={{ overflowWrap: "anywhere" }}>주문번호 {data.orderId}</p>}
        {data.pending ? <p role="status">승인 결과를 확인하고 있어요. 다시 결제하지 마세요. <button className="mp-quiet" onClick={() => location.reload()}>새로고침</button></p> :
          data.failed && <p role="alert">최근 결제 또는 갱신에 실패했어요. 정기결제가 중단됐습니다.</p>}
        {info.renew && info.state === "trial" && <p role="status">정기구독이 활성화됐어요. 편집기에서 홈페이지를 공개할 수 있어요.</p>}
        {trial && !canSchedule && !info.renew && <p>무료 이용 종료 전 30일 이내에 유료 전환을 신청할 수 있어요.
          {data.now < startWindow ? " " + dateK(startWindow) + "부터 신청해 주세요." : " 무료 이용 기한이 변경된 경우에는 만료 후 구독할 수 있어요."}</p>}
        {registering && <Script src="https://js.tosspayments.com/v2/standard" onReady={() => setSdk(true)}
          onError={() => setError("카드 등록창을 불러오지 못했어요.")} />}
        {eligible && <>
          <h3>{first ? "첫 1개월(30일) 무료" : "이즈마이페이지 월 구독"}</h3>
          {first && <p>{data.registered ? "구독을 시작하면" : "결제카드 등록이 완료되면"} 정기구독이 바로 시작돼요.
            홈페이지를 공개하지 않아도 무료 기간이 지나면 결제됩니다.</p>}
          <dl>
            <dt>오늘 결제</dt><dd>{restart ? amount : "0원"}</dd>
            <dt>첫 결제일</dt><dd>{chargeLabel}{first && " (오늘 등록 시)"}</dd>
            <dt>정기결제 금액</dt><dd>월 {amount} (부가세 포함)</dd>
          </dl>
          {restart && <p>무료 이용 혜택을 이미 사용했어요. 지금 결제하면 한 달간 이용할 수 있어요.</p>}
          <p>구독 관리에서 다음 결제 전에 정기결제를 취소할 수 있어요. {!restart && "무료 기간에 취소하면 결제 없이 즉시 비공개로 바뀌어요. "}
            유료 구독 중 해지하면 이미 결제한 기간까지 이용할 수 있어요.</p>
          <div className="mp-actions">
            <Link className="mp-quiet" href="/terms" target="_blank">이용약관</Link>
            <Link className="mp-quiet" href="/service/refunds" target="_blank">해지·환불 규정</Link>
          </div>
          <label style={{ display: "flex", gap: 10, marginBlock: 16 }}>
            <input style={{ width: 20, height: 20, flexShrink: 0 }} type="checkbox" checked={accepted}
              disabled={busy} onChange={e => setAccepted(e.target.checked)} />
            {first ? "첫 30일은 0원이며, 무료 기간 종료 시점부터" : restart ? "지금부터" : chargeLabel + "부터"} 매월 {amount} 자동결제에 동의합니다.
          </label>
          <div className="mp-actions">
            <button className="mp-primary" disabled={busy || !accepted || (!!registering && !sdk)}
              onClick={() => act(data.registered ? "subscribe" : "start")}>
              {busy ? "처리 중…" : restart
                ? (data.registered ? "" : "카드 등록 후 ") + amount + " 결제하고 구독 시작"
                : data.registered ? first ? "무료로 정기구독 시작" : "정기구독 신청" : "결제카드 등록"}
            </button>
          </div>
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
