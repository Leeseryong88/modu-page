"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import type { TestView } from "@/lib/toss-test";
import { checkout, checkoutPath } from "@/lib/checkout";
import { dateK, formatKRW, MONTHLY_PRICE } from "@/lib/subscription";

const titles = {
  empty: "결제수단을 등록해 주세요",
  registering: "카드 등록이 완료되지 않았어요",
  ready: "카드 등록 완료",
  scheduled: "첫 결제 예약",
  charging: "승인 처리 중",
  paid: "결제 완료",
  refunded: "전액 취소 완료",
  refunding: "취소 처리 중",
  failed: "결제 실패",
  unknown: "결제 상태 확인 필요",
  removing: "등록 해제 중",
};
const prompts = {
  refund: "테스트 승인을 전액 취소할까요? 실제 이용 기간은 바뀌지 않아요.",
  stop: "결제 예약만 취소할까요? 홈페이지는 무료 기간까지 공개할 수 있어요.",
  remove: "테스트 카드를 해제할까요? 다음에 다시 등록할 수 있어요.",
};
export function PaymentMethod({
  open,
  disabled,
  owner,
}: {
  open: () => void;
  disabled: boolean;
  owner: string;
}) {
  const [data, setData] = useState<TestView>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<keyof typeof prompts>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const stage = data?.stage;
  useEffect(() => {
    let live = true;
    const load = () =>
      checkout("status", {}, owner)
        .then((info) => {
          if (live) setData(info);
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    if (!stage) void load();
    const id =
      stage && ["charging", "refunding", "removing", "scheduled"].includes(stage)
        ? setInterval(
            () => {
              if (!document.hidden) void load();
            },
            stage === "scheduled" ? 60000 : 9000,
          )
        : undefined;
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [stage, owner]);
  async function run(action: keyof typeof prompts | "check" | "status") {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const next = await checkout(action, action === "status" ? {} : { version: data?.version }, owner);
      setData(next);
      setConfirm(undefined);
      if (action === "stop") setNotice("결제 예약을 취소했어요. 무료 기간은 유지돼요.");
      if (action === "remove") setNotice("카드 등록을 해제했어요.");
      if (action === "refund") setNotice("테스트 결제를 전액 취소했어요.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "다시 시도해 주세요.");
      await checkout("status", {}, owner)
        .then(setData)
        .catch(() => {});
      setConfirm(undefined);
    } finally {
      setBusy(false);
    }
  }
  const canPay = stage && ["ready", "refunded", "failed", "scheduled"].includes(stage);
  return (
    <section className="mp-card" aria-busy={busy}>
      <div className="mp-flex">
        <h2>결제수단 및 내역</h2>
        <span>테스트 모드</span>
      </div>
      <p>실제 요금은 청구되지 않아요. 결제 테스트로 공개 기간이 연장되지는 않아요.</p>
      {error && (
        <p role="alert">
          {error} <button onClick={() => run("status")}>다시 확인</button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">결제 내역을 확인하고 있어요…</p>}
      {data && (
        <>
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CreditCard size={20} />
            {titles[data.stage]}
          </h3>
          {data.registered && (
            <dl>
              <dt>결제수단</dt>
              <dd>토스페이먼츠 · 테스트 카드</dd>
              {data.due && (
                <>
                  <dt>승인 예정</dt>
                  <dd>{dateK(data.due)} 이후 1회</dd>
                </>
              )}
              {(data.due || data.orderId) && (
                <>
                  <dt>테스트 금액</dt>
                  <dd>{data.orderAmount ? formatKRW(data.orderAmount) : MONTHLY_PRICE}</dd>
                </>
              )}
              {data.orderId && (
                <>
                  <dt>주문번호</dt>
                  <dd style={{ overflowWrap: "anywhere" }}>{data.orderId}</dd>
                </>
              )}
            </dl>
          )}
          {data.error && <p role="alert">처리 결과를 확인해 주세요. ({data.error})</p>}
          {confirm ? (
            <div className="mp-info">
              <p>{prompts[confirm]}</p>
              <div className="mp-actions">
                <button className="mp-primary" disabled={busy} onClick={() => run(confirm)}>
                  {busy
                    ? "처리 중…"
                    : confirm === "refund"
                      ? "전액 취소 확정"
                      : confirm === "stop"
                        ? "예약 취소 확정"
                        : "카드 해제 확정"}
                </button>
                <button className="mp-quiet" disabled={busy} onClick={() => setConfirm(undefined)}>
                  돌아가기
                </button>
              </div>
            </div>
          ) : (
            <div className="mp-actions">
              {!data.registered && (
                <button type="button" className="mp-primary" onClick={open} disabled={busy || disabled}>
                  카드 등록하기
                </button>
              )}
              {canPay && (
                <Link className="mp-quiet" href={checkoutPath + "?preview=1"}>
                  한 달 뒤 결제 미리 체험
                </Link>
              )}
              {stage === "scheduled" && (
                <button className="mp-quiet" onClick={() => setConfirm("stop")}>
                  결제 예약 취소
                </button>
              )}
              {(stage === "paid" || stage === "unknown") && (
                <button className="mp-quiet" disabled={busy} onClick={() => run("check")}>
                  결제 상태 조회
                </button>
              )}
              {stage === "paid" && (
                <button className="mp-quiet" disabled={busy} onClick={() => setConfirm("refund")}>
                  테스트 결제 취소
                </button>
              )}
              {canPay && stage !== "scheduled" && (
                <button className="mp-quiet" onClick={() => setConfirm("remove")}>
                  카드 등록 해제
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
