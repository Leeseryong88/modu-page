"use client";

import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";
import { dateK } from "@/lib/subscription";
import { datePreset, reportPeriod, shiftDay } from "@/lib/operations-report";
import { koreaDate } from "@/lib/visit-stats";
import type { OperationsReport } from "@/lib/server/operations-metrics";
import { useOperations } from "../operations-frame";
import { Trend, download } from "./trend";
import { Actions, ActivityCards, Behavior, Revenue, RevenueCards } from "./breakdown";
import "./analytics.css";

const tabs = ["매출·구독", "사용자 패턴", "운영 점검"];
const ranges = [["7", "7일"], ["30", "30일"], ["90", "90일"], ["month", "이번 달"], ["last", "지난달"]] as const;

function Analysis({ report, refreshing, refresh }: {
  report: OperationsReport; refreshing: boolean; refresh: () => void;
}) {
  const { stats } = useOperations();
  const [tab, setTab] = useState(0);
  const [range, setRange] = useState("30");
  const [custom, setCustom] = useState(() => datePreset("30", report.at));
  const { from, to } = range === "custom" ? custom : datePreset(range, report.at);
  const today = koreaDate(report.at);
  const selection = from && to && from >= "2000-01-01" && to <= today ? reportPeriod(report.series, from, to) : null;
  const users = tab === 1;
  return (
    <>
      <header className="ar-row ar-head">
        <div>
          <h1>수익·사용자 분석</h1>
          <p>{dateK(report.at)} 기준 · 한국 시간</p>
        </div>
        <div className="ar-buttons">
          {tab !== 2 && <button disabled={!selection} onClick={() => selection && download(selection.days)}>
            <Download size={16}/>CSV 저장
          </button>}
          <button disabled={refreshing} onClick={refresh}>
            <RefreshCw size={16}/>{refreshing ? "집계 중…" : "새로고침"}
          </button>
        </div>
      </header>
      <div className="ar-tabs" role="group" aria-label="분석 화면">
        {tabs.map((label,i) => <button key={label} aria-pressed={tab === i} onClick={() => setTab(i)}>{label}</button>)}
      </div>
      {tab === 2 ? <Actions report={report} stats={stats} /> : (
        <>
          <div className="ar-row ar-filters">
            <div className="ar-switch" role="group" aria-label="조회 기간">
              {ranges.map(([key, label]) => (
                <button key={key} aria-pressed={range === key} onClick={() => setRange(key)}>{label}</button>
              ))}
            </div>
            <div className="ar-dates">
              <input aria-label="조회 시작일" type="date" min="2000-01-01" max={today} value={from}
                onChange={e => { setCustom({ from: e.target.value, to }); setRange("custom"); }}/>
              <span>–</span>
              <input aria-label="조회 종료일" type="date" min={from} max={today} value={to}
                onChange={e => { setCustom({ from, to: e.target.value }); setRange("custom"); }}/>
            </div>
          </div>
          {!selection ? <p className="ar-error" role="alert">오늘까지 최대 366일 이내로 시작일과 종료일을 선택해 주세요.</p> : (
            <>
              {users ? (
                <>
                  <ActivityCards report={report} />
                  <p className="ar-note">활성자는 오늘을 포함해 최근 30일 내 로그인·저장·공개한 회원이에요. 현재 결제한 이용 기간이 남아 있으면 유료로 분류해요. 날짜 선택은 아래 유입 차트와 가입자 성과에 적용돼요.</p>
                </>
              ) : (
                <>
                  <RevenueCards sum={selection.sum} previous={selection.previous}/>
                  <p className="ar-note">직전 기간 {selection.previous.day} – {shiftDay(from, -1)} · 전환율은 선택 기간에 체험 시작일로부터 30일이 지난 회원 중 현재까지 결제한 비율이에요.</p>
                </>
              )}
              <Trend key={tab + from + to} days={selection.days} users={users}/>
              {users ? <Behavior report={report} sum={selection.sum}/> : <Revenue report={report} sum={selection.sum}/>}
            </>
          )}
        </>
      )}
    </>
  );
}

export default function AnalyticsPage() {
  const { refresh: refreshOverview } = useOperations();
  const [report, setReport] = useState<OperationsReport>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  async function read(refresh: boolean) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const next = await api<OperationsReport>("/api/admin", {
        method: "POST", body: JSON.stringify({ action: "analytics", refresh }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
      });
      if (!controller.signal.aborted) setReport(next);
    } catch {
      if (!controller.signal.aborted) setError("분석 자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => void read(false), 0);
    return () => { window.clearTimeout(timer); request.current?.abort(); };
  }, []);
  function reload() {
    void read(true);
    void refreshOverview();
  }
  return (
    <div className="ar" aria-busy={busy}>
      {error && <div className="ar-error" role="alert">{error} <button onClick={reload}>다시 시도</button></div>}
      {report ? <Analysis report={report} refresh={reload} refreshing={busy}/> : (
        <><h1>수익·사용자 분석</h1>{busy && <p className="state-panel" role="status">결제와 회원 활동을 집계하고 있어요…</p>}</>
      )}
    </div>
  );
}
