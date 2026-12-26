"use client";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api-client";
import { labelFor } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";
import { visitParts, type VisitSummary } from "@/lib/visit-stats";
import "./visit-stats.css";

export function VisitStats({
  slug,
  enabled,
  content,
  onChange,
}: {
  slug: string;
  enabled: boolean;
  content: SiteContent;
  onChange: (value: boolean) => void;
}) {
  const [summary, setSummary] = useState<VisitSummary>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api<VisitSummary>("/api/site/stats")
      .then((data) => {
        if (!active) return;
        if (!data.enabled) setError("통계 설정이 바뀌었어요. 페이지를 새로고침해 주세요.");
        else setSummary(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [enabled, revision]);
  async function change() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ enabled: boolean }>("/api/site/stats", {
        method: "POST",
        body: JSON.stringify({ slug, enabled: !enabled }),
      });
      setSummary(undefined);
      onChange(result.enabled);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const days = summary?.days ?? [];
  const today = days.at(-1);
  const max = Math.max(1, ...days.map((d) => d.visitors));
  const top = visitParts
    .map((part) => ({
      part,
      count: days.reduce((n, d) => n + (d.parts[part] ?? 0), 0),
    }))
    .filter((row) => row.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);
  return (
    <section className="visit-stats" aria-labelledby="visit-title">
      <header>
        <h2 id="visit-title">방문 통계</h2>
        {enabled && (
          <button
            type="button"
            className="visit-refresh"
            aria-label="통계 새로고침"
            disabled={busy || (!summary && !error)}
            onClick={() => {
              setSummary(undefined);
              setError("");
              setRevision((r) => r + 1);
            }}
          >
            <RefreshCw size={16} />
          </button>
        )}
        <button
          type="button"
          className="visit-enable"
          disabled={busy}
          aria-pressed={enabled}
          onClick={() => void change()}
        >
          {busy ? "변경 중…" : enabled ? "통계 끄기" : "통계 켜기"}
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!enabled && (
        <p>
          통계를 켜면 공개 사이트의 방문 수와 자주 보는 영역을 확인할 수 있어요. 켠 시점부터 집계하며 방문자를
          식별하는 정보는 남기지 않아요.
        </p>
      )}
      {enabled && !summary && !error && <p role="status">통계를 불러오고 있어요…</p>}
      {enabled && summary && today && (
        <>
          <p>오늘 · 한국 시간 기준</p>
          <dl>
            <div>
              <dt>방문자 추정</dt>
              <dd>{today.visitors.toLocaleString("ko-KR")}</dd>
            </div>
            <div>
              <dt>페이지 조회</dt>
              <dd>{today.views.toLocaleString("ko-KR")}</dd>
            </div>
            <div>
              <dt>전화 버튼 클릭</dt>
              <dd>{today.calls.toLocaleString("ko-KR")}</dd>
            </div>
            <div>
              <dt>받은 문의</dt>
              <dd>{summary.inquiries.toLocaleString("ko-KR")}</dd>
            </div>
          </dl>
          <div className="visit-report">
            <div>
              <h3>최근 7일 방문자 추정</h3>
              <ol className="visit-days">
                {days.map((d) => (
                  <li key={d.day}>
                    <span>{d.visitors}</span>
                    <i style={{ height: Math.max(2, (d.visitors / max) * 60) }} />
                    <time dateTime={d.day}>{Number(d.day.slice(5, 7)) + "/" + Number(d.day.slice(-2))}</time>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h3>최근 7일 많이 본 영역</h3>
              {top.length ? (
                <ol className="visit-top">
                  {top.map(({ part, count }) => (
                    <li key={part}>
                      {labelFor(content, part)}
                      <span>{count}회</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>방문이 쌓이면 영역별로 알려드려요.</p>
              )}
            </div>
          </div>
          <details>
            <summary>집계 기준 알아보기</summary>
            <p>
              방문자는 기기에 마지막 방문일만 기록해 주소별로 하루 한 번 추정해요. 브라우저나 기기를 바꾸면
              중복될 수 있어요. 추적 거부 설정, 저장 제한, 빠른 이탈 등으로 일부 방문은 빠질 수 있어요.
            </p>
            <p>
              영역은 화면에 나타난 종류별로, 전화 버튼은 누른 페이지별로 한 번씩 세요. 실제 통화 여부는 알 수
              없어요. 받은 문의는 오늘 도착해 보관 중인 문의 수예요.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
