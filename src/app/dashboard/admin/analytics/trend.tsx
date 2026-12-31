import { useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { exportReport, reportColumns, type Metric, type ReportDay } from "@/lib/operations-report";

export const number = (n: number) => n.toLocaleString("ko-KR");
export const money = (n: number) => number(n) + "원";
export const count = (n: number) => number(n) + "명";
export const cases = (n: number) => number(n) + "건";
export const percent = (n: number | null) => n === null ? "—" : number(n) + "%";
const date = (s: string) => s.slice(5).replace("-", ".");
const amount = (m: Metric) => ["net", "gross", "refunds"].includes(m);

export function download(days: ReportDay[]) {
  const file = URL.createObjectURL(new Blob([exportReport(days)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = file;
  link.download = "운영현황_" + days[0].day + "_" + days.at(-1)!.day + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(file), 1000);
}

export function Trend({ days, users }: { days: ReportDay[]; users: boolean }) {
  const metrics: Metric[] = users ? ["accounts", "published", "trials", "firstPaid"] : ["net", "gross", "refunds", "orders"];
  const [metric, setMetric] = useState(metrics[0]);
  const [index, select] = useState<number>();
  const [page, setPage] = useState(0);
  const size = Math.ceil(days.length / 31);
  const buckets = Array.from({ length: Math.ceil(days.length / size) }, (_, i) => {
    const group = days.slice(i * size, i * size + size);
    const label = date(group[0].day) + (group.length > 1 ? " – " + date(group.at(-1)!.day) : "");
    return { label, value: group.reduce((sum, row) => sum + row[metric], 0) };
  });
  const high = Math.max(0, ...buckets.map(b => b.value));
  const low = Math.min(0, ...buckets.map(b => b.value));
  const range = high - low || 1;
  const mixed = high > 0 && low < 0;
  const active = buckets[index ?? buckets.length - 1];
  const fmt = amount(metric) ? money : metric === "orders" ? cases : count;
  const rows = [...days].reverse().slice(page * 10, page * 10 + 10);
  const label = reportColumns[metric];
  return (
    <section className="ar-panel ar-trend">
      <div className="ar-row">
        <h2>{users ? "회원 유입과 전환" : "기간별 매출"}</h2>
        <div className="ar-switch" role="group" aria-label="차트 항목">
          {metrics.map(m => <button type="button" key={m} aria-pressed={metric === m}
            onClick={() => { setMetric(m); select(undefined); }}>{reportColumns[m]}</button>)}
        </div>
      </div>
      <div className="ar-readout" aria-live="polite">
        <span>{active.label}</span><strong>{fmt(active.value)}</strong>
        <small>{size === 1 ? "일별" : size + "일 단위 합계"}</small>
      </div>
      <div className="ar-chart">
        {(high !== low) && (
          <div className="ar-axis" aria-hidden>
            <span>{number(high)}</span>
            {mixed && Math.min(-low, high) / range > .18 && <b style={{ top: high / range * 100 + "%" }}>0</b>}
            {!mixed && range % 2 === 0 && <span>{number((high + low) / 2)}</span>}
            <span>{number(low)}</span>
          </div>
        )}
        <div className="ar-plot" role="group" aria-label={label + " 추이"}>
        <div className="ar-grid" style={{ bottom: (-low / range * 100) + "%" }} />
        {!high && !low && <div className="ar-zero">이 기간에 기록된 {label} 데이터가 없어요.</div>}
        {buckets.map(({ label: period, value }, i) => (
          <button type="button" key={period} aria-label={period + " " + label + " " + fmt(value)}
            aria-pressed={active === buckets[i]} data-negative={value < 0}
            onPointerEnter={() => select(i)} onFocus={() => select(i)} onClick={() => select(i)}>
            <i style={{ bottom: (Math.min(value, 0) - low) / range * 100 + "%",
              height: Math.abs(value) / range * 100 + "%", minHeight: value ? 2 : 0 }} />
          </button>
        ))}
        </div>
        <div className="ar-scale">
          <span>{date(days[0].day)}</span>
          {days.length > 6 && <span>{date(days[Math.floor(days.length / 2)].day)}</span>}
          {days.length > 1 && <span>{date(days.at(-1)!.day)}</span>}
        </div>
      </div>
      <details className="ar-table">
        <summary>일별 상세 내역</summary>
        <div>
          <table>
            <thead><tr><th>날짜</th>{metrics.map(m => <th key={m}>{reportColumns[m]}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.day}><th>{row.day}</th>
              {metrics.map(m => <td key={m}>{amount(m) ? money(row[m]) : number(row[m])}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <footer>
          <button onClick={() => download(days)}><Download size={15} />CSV 저장</button>
          <button aria-label="이전 쪽" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
          {page + 1} / {Math.ceil(days.length / 10)}
          <button aria-label="다음 쪽" disabled={(page + 1) * 10 >= days.length} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
        </footer>
      </details>
    </section>
  );
}
