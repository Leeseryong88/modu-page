import Link from "next/link";
import { ArrowUpRight, CalendarClock } from "lucide-react";
import { PRICE, type Overview } from "@/lib/subscription";
import type { OperationsReport } from "@/lib/server/operations-metrics";
import { conversionRate, type ReportDay } from "@/lib/operations-report";
import { cases, count, money, number, percent } from "./trend";

type Report = OperationsReport;
export function Card({ title, value, note, delta }: {
  title: string; value: string; note: string; delta?: number;
}) {
  return (
    <div className="ar-card">
      <span>{title}</span>
      <strong>{value}</strong>
      <small data-move={delta === undefined || delta === 0 ? undefined : delta > 0 ? "up" : "down"}>{note}</small>
    </div>
  );
}

function change(current: number, before: number) {
  const delta = current - before;
  return { delta, note: !delta ? "직전 기간과 동일" : "직전 대비 " + (delta > 0 ? "+" : "") + money(delta) };
}

export function RevenueCards({ sum, previous }: { sum: ReportDay; previous: ReportDay }) {
  return (
    <div className="ar-cards">
      <Card title="기간 순매출" value={money(sum.net)} {...change(sum.net, previous.net)} />
      <Card title="결제 승인액" value={money(sum.gross)} note={cases(sum.orders) + " · 첫 결제 " + count(sum.firstPaid)} />
      <Card title="환불 지급액" value={money(sum.refunds)} note={"지급 확인 " + cases(sum.refundCount)} />
      <Card title="구독 전환율" value={percent(conversionRate(sum))}
        note={sum.mature ? "체험 " + count(sum.mature) + " 중 " + count(sum.converted) + " 결제" : "30일 도달자 없음"} />
    </div>
  );
}

function Lines({ rows }: { rows: [string, string][] }) {
  return <dl className="ar-lines">{rows.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Revenue({ report, sum }: { report: Report; sum: ReportDay }) {
  const c = report.current;
  return (
    <>
      <p className="ar-note">순매출은 승인액에서 해당 기간에 지급 확인한 환불을 뺀 금액이에요. 수수료와 세금은 차감하지 않았어요.</p>
      <div className="ar-pair">
        <section className="ar-panel">
          <div className="ar-row"><h2>예상 매출</h2><span className="ar-tag"><CalendarClock size={14}/>향후 30일</span></div>
          <strong className="ar-big">{money(c.forecast)}</strong>
          <Lines rows={[
            ["체험 후 첫 결제 " + cases(c.upcomingTrials), money(c.upcomingTrials * PRICE)],
            ["유료 정기 갱신 " + cases(c.upcomingPaid), money(c.upcomingPaid * PRICE)],
          ]} />
          {!!report.charges.length && <details className="ar-schedule">
            <summary>결제 예정일별 보기</summary>
            <Lines rows={report.charges.map(r => [r.day + " · " + cases(r.trial + r.paid), money((r.trial + r.paid) * PRICE)])} />
          </details>}
          <p>유효한 자동결제의 다음 1회만 월 {money(PRICE)}으로 계산해요. 해지·미승인·확인 중인 결제는 제외하며 실제 매출과 다를 수 있어요.</p>
        </section>
        <section className="ar-panel">
          <div className="ar-row"><h2>월 반복 매출</h2><span className="ar-tag">현재 기준</span></div>
          <strong className="ar-big">{money(c.mrr)}</strong>
          <Lines rows={[
            ["자동 갱신 중인 유료 회원", count(c.renewing)],
            ["유료 이용 기간 중", count(c.paid)],
            ["무료 체험 중", count(c.trial)],
            ["자동 갱신을 끈 유료 회원", count(c.endingPaid)],
          ]} />
          <p>자동 갱신 중인 유료 회원 수에 현재 월 요금을 곱한 금액이에요. 무료 체험과 지원 기간은 제외해요.</p>
        </section>
      </div>
      <section className="ar-panel">
        <h2>선택 기간의 구독 변화</h2>
        <Lines rows={[
          ["체험 시작", count(sum.trials)], ["첫 결제", count(sum.firstPaid)],
          ["재결제·갱신", cases(sum.orders - sum.firstPaid)],
          ["다음 결제 해지·무료 이용 종료", cases(sum.stopped)], ["결제 미승인", cases(sum.failed)],
        ]} />
      </section>
    </>
  );
}

function Bars({ rows, base }: { rows: [string, number][]; base?: number }) {
  const max = base ?? Math.max(...rows.map(r => r[1]));
  return <div className="ar-bars">{rows.map(([label, n]) => (
    <div key={label}><span>{label}</span><div><i style={{ width: (max ? n * 100 / max : 0) + "%" }} /></div>
      <b>{number(n)}{base ? " · " + percent(Math.round(1000 * n / base) / 10) : ""}</b>
    </div>
  ))}</div>;
}

const parts: Record<string, string> = {
  hero: "대표 화면", about: "소개", projects: "작업물", services: "서비스", career: "경력",
  schedule: "일정", reviews: "후기", faq: "자주 묻는 질문", contact: "연락처",
};

export function ActivityCards({ report }: { report: Report }) {
  const c = report.current;
  return (
    <div className="ar-cards">
      <Card title="30일 활성자" value={count(c.paidActive + c.freeActive)} note={"최근 7일 " + count(c.weekly)} />
      <Card title="유료 활성자" value={count(c.paidActive)} note={"유료 이용자 " + count(c.paid) + " 중"} />
      <Card title="무료 활성자" value={count(c.freeActive)} note="무료 제작·체험·지원 등" />
      <Card title="30일 미활동" value={count(c.inactive)} note={"유료 회원 " + count(c.inactivePaid) + " 포함"} />
    </div>
  );
}

export function Behavior({ report, sum }: { report: Report; sum: ReportDay }) {
  const { activity, current, traffic } = report;
  const popular = Object.entries(traffic.parts).filter(([, n]) => n > 0).sort((a,b) => b[1] - a[1]).slice(0, 5);
  return (
    <>
      <div className="ar-pair">
        <section className="ar-panel">
          <h2>선택 기간 가입자의 현재 성과</h2>
          <Bars base={sum.accounts} rows={[
            ["가입", sum.accounts], ["사이트 보유", sum.createdSite], ["공개 경험", sum.launched], ["결제 경험", sum.subscribed],
          ]} />
          <p>각 항목은 해당 기간에 가입한 계정 중 조건을 충족하는 비율이에요. 삭제한 홈페이지는 제작·공개 집계에서 빠져요.</p>
        </section>
        <section className="ar-panel">
          <div className="ar-row"><h2>홈페이지 운영 현황</h2><span className="ar-tag">현재 기준</span></div>
          <Lines rows={[
            ["이용 가능 계정", count(current.accounts)], ["공개 중", cases(current.live)],
            ["첫 공개 전", cases(current.drafts)], ["지원 기간 중", count(current.support)],
            ["제한·비활성 계정", count(current.disabled)],
          ]} />
        </section>
      </div>
      <div className="ar-pair">
        <section className="ar-panel">
          <h2>요일별 마지막 활동</h2>
          <Bars rows={activity.weekdays.map((n, i) => ["일월화수목금토"[i] + "요일", n])} />
        </section>
        <section className="ar-panel">
          <h2>시간대별 마지막 활동</h2>
          <Bars rows={activity.hours.map((n, i) => [i * 4 + "–" + (i + 1) * 4 + "시", n])} />
          <p>최근 30일 내 마지막 로그인·저장·공개 중 가장 최근 시각으로 회원당 한 번만 집계해요.</p>
        </section>
      </div>
      <section className="ar-panel">
        <div className="ar-row"><h2>공개 홈페이지 방문 패턴</h2><span className="ar-tag">최근 7일</span></div>
        <p>방문 통계를 켠 공개 홈페이지 {cases(traffic.sites)}에서 조회 {cases(traffic.views)}, 전화 버튼 클릭 {cases(traffic.calls)}이 기록됐어요.</p>
        {!!popular.length && <p>가장 많이 본 섹션 순서예요.</p>}
        {!!popular.length && <Bars rows={popular.map(([id,n]) => [parts[id],n])} />}
      </section>
    </>
  );
}

export function Actions({ report, stats }: { report: Report; stats?: Overview | null }) {
  const { current: c } = report;
  const base = "/dashboard/admin";
  const items = [
    ["결제 결과 확인 중", cases(c.pending), "/billing"],
    ["예정 시각을 지난 미처리 결제", cases(c.overdue), "/billing"],
    ["7일 내 이용 기한", count(stats?.ending ?? c.expiring), "?filter=ending"],
    ["유료 구독 기간 중", count(c.paid), "?filter=paid"],
    ["무료 체험 기간 중", count(c.trial), "?filter=trial"],
    ["환불 검토", stats ? cases(stats.pending) + " · " + money(stats.pendingAmount) : "확인", "?view=refunds"],
    ["환불 지급 대기", stats ? cases(stats.approved) + " · " + money(stats.approvedAmount) : "확인", "?view=refunds&filter=approved"],
    ["답변 대기 문의", stats ? cases(stats.pendingSupport) : "확인", "/support"],
    ["새 제작 견적", stats ? cases(stats.newQuotes) : "확인", "/quotes"],
    ["새 신고", stats ? cases(stats.newReports) : "확인", "/reports"],
  ];
  return (
    <section className="ar-panel ar-actions">
      <h2>처리할 업무와 회원 목록</h2>
      <p>항목을 누르면 해당 관리 화면으로 이동해요. 회원 목록은 제한 계정이나 지원 연장 기간도 포함할 수 있어요.</p>
      {items.map(([label, value, href]) => (
        <Link key={label} href={base + href}><span>{label}</span><strong>{value}</strong><ArrowUpRight size={17}/></Link>
      ))}
    </section>
  );
}
