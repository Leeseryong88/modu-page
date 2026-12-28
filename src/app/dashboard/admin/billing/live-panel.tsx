"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { SiteHeader } from "@/components/site-header";
import { api } from "@/lib/api-client";
import { dateK } from "@/lib/subscription";
import "./billing.css";

type Status = {
  mid: string;
  cron: { at: number; due: number; failed: number } | null;
  pending: string[];
  verified: boolean;
};

function Health() {
  const [data, setData] = useState<Status>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  async function probe() {
    setBusy(true);
    setError("");
    try {
      setData(await api<Status>("/api/admin/billing", { method: "POST", body: JSON.stringify({ action: "probe" }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "연결을 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    api<Status>("/api/admin/billing", { method: "POST", body: JSON.stringify({ action: "status" }) })
      .then(value => { if (active) setData(value); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);
  return <>
    <Link href="/dashboard/admin">운영 관리로 돌아가기</Link>
    <h1>토스페이먼츠 정기결제</h1>
    {data && <>
      <p>실결제 · 상점아이디 {data.mid}</p>
      <p>최초 구독은 결제카드 등록과 함께 시작됩니다. 첫 30일 무료, 이후 월 19,800원 자동결제입니다.</p>
      <section className="tb-health">
        <h2>정기결제 실행 기록</h2>
        <p>5분 간격 · {data.cron ? dateK(data.cron.at) + " 실행 · 대상 " + data.cron.due + "건 · 오류 " + data.cron.failed + "건" : "첫 실행 대기 중"}</p>
        {data.pending.length > 0 && <><h2>승인 확인 중인 주문 (최대 20건)</h2>
          <p>토스 상점관리자에서 주문번호로 확인하세요. 동일 주문을 다시 청구하지 마세요.</p>
          {data.pending.map(id => <p key={id}>{id}</p>)}</>}
        <p>환불은 토스에서 해당 주문을 취소하고 실제 환급을 확인한 뒤 회원 관리에서 지급 확인을 기록하세요.</p>
      </section>
    </>}
    <button disabled={busy} onClick={probe}>결제 없이 운영 API 연결 확인</button>
    {error ? <p role="alert">{error}</p> : data?.verified && <p role="status">운영 주문 조회 API 인증에 성공했어요.</p>}
  </>;
}

export default function LivePanel() {
  const { user, admin } = useAuth();
  return <>
    <SiteHeader />
    <main className="toss-lab" id="main">
      {admin ? <Health key={user?.uid} /> : <p role="alert">관리자만 사용할 수 있어요.</p>}
    </main>
  </>;
}
