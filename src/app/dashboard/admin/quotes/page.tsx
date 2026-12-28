"use client";
import { publicSiteUrl } from "@/lib/brand";

import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import { Mail, Phone, RefreshCw, ArrowLeft, Copy } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { DashboardNav } from "@/components/dashboard-nav";
import { SiteHeader } from "@/components/site-header";
import { api } from "@/lib/api-client";
import {
  stageNames as quoteLabels,
  quoteStages,
  phoneDigits,
  quoteDays,
  type Quote,
  type QuoteCursor,
  type QuoteStage,
  type QuotePage,
} from "@/lib/quotes";
import "@/components/plans.css";
import "../operations.css";
import "./quotes.css";
import { reviewStages } from "@/lib/content-policy";
import { usePathname } from "next/navigation";

const post = <T,>(data: object) => api<T>("/api/admin", { method: "POST", body: JSON.stringify(data) });
const timestamp = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
type Filter = QuoteStage | "priority";
const read = (reports: boolean, stage?: Filter, cursor?: QuoteCursor) =>
  post<QuotePage>({ action: "quotes", reports, stage, cursor });
const publicationStatus = {
  same: "신고 당시와 같은 공개본",
  changed: "신고 이후 새로 발행됨",
  unavailable: "현재 공개 중지",
  unknown: "발행 시점 확인 필요",
};

function Entry({
  item,
  onSaved,
  onDirty,
}: {
  item: Quote;
  onSaved: (item: Quote) => Promise<void>;
  onDirty: (id: string, dirty: boolean) => void;
}) {
  const [note, setNote] = useState(item.note);
  const [stage, setStage] = useState(item.stage);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const report = item.report;
  const stageNames = report ? reviewStages : quoteLabels;
  const isMail = item.contact.includes("@");
  const link = isMail
    ? "mailto:" +
      item.contact +
      "?subject=" +
      encodeURIComponent(report ? "이즈마이페이지 신고 처리 안내" : "이즈마이페이지 맞춤 제작 견적 안내")
    : "tel:" + phoneDigits(item.contact);
  const dirty = note !== item.note || stage !== item.stage;
  useEffect(() => {
    onDirty(item.id, dirty);
    return () => onDirty(item.id, false);
  }, [dirty, item.id, onDirty]);
  async function save() {
    setPending(true);
    setError("");
    try {
      await post({
        action: "updateQuote",
        reports: !!report,
        id: item.id,
        revision: item.revision,
        stage,
        note,
      });
      onDirty(item.id, false);
      await onSaved({
        ...item,
        note: note.trim(),
        stage,
        revision: item.revision + 1,
        updatedAt: Date.now(),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="qm-entry">
      <summary>
        <span className="qm-status" data-stage={item.stage}>
          {stageNames[item.stage]}
        </span>
        <b>
          {report && report.priority + " · "}
          {report ? publicSiteUrl(report.slug) : item.name}
        </b>
        <span>{item.services.join(" · ")}{report?.current && " · " + publicationStatus[report.current]}</span>
        <time dateTime={new Date(item.createdAt).toISOString()}>{timestamp.format(item.createdAt)}</time>
      </summary>
      <div className="qm-content">
        <div>
          {report && (
            <>
              <div className="qm-actions">
                {report.current !== "unavailable" && (
                  <a className="mp-quiet" href={publicSiteUrl(report.slug)} target="_blank" rel="noopener noreferrer">
                    공개본 보기
                  </a>
                )}
                <a
                  className="mp-quiet"
                  href={"/dashboard/admin?site=" + report.slug}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  게시자 연락·공개 관리
                </a>
              </div>
              <small>
                {Number.isFinite(Date.parse(report.publishedAt)) &&
                  "신고 당시 발행일 " + timestamp.format(Date.parse(report.publishedAt)) + " · "}
                {publicationStatus[report.current ?? "unknown"]}
              </small>
              {report.signal && <p>재검사 결과 · {report.signal} 의심</p>}
            </>
          )}
          <h3>{report ? "신고 내용" : "의뢰 내용"}</h3>
          <p>{item.message}</p>
          <h3>회신 연락처</h3>
          <b>{item.contact}</b>
          <div className="qm-actions">
            <a className="mp-quiet" href={link}>
              {isMail ? <Mail size={16} /> : <Phone size={16} />}
              {isMail ? "메일 쓰기" : "전화하기"}
            </a>
            <button
              className="mp-quiet"
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(item.contact);
                  setCopied("복사 완료");
                } catch {
                  setCopied("연락처를 직접 선택해 복사해 주세요.");
                }
              }}
            >
              <Copy size={16} />
              연락처 복사
            </button>
            <span role="status">{copied}</span>
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            진행 상태
            <select value={stage} disabled={pending} onChange={(e) => setStage(e.target.value as QuoteStage)}>
              {quoteStages.map((s) => (
                <option key={s} value={s}>
                  {stageNames[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {report ? "조치 및 통지 기록" : "상담 메모"} (관리자용)
            <textarea
              rows={4}
              disabled={pending}
              value={note}
              maxLength={1500}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                report
                  ? "검토 근거, 조치와 기한, 당사자 통지 일시를 기록하세요."
                  : "연락한 날짜, 안내한 금액과 다음 일정을 기록하세요."
              }
            />
          </label>
          <small>마지막 변경 {timestamp.format(item.updatedAt)}</small>
          {error && <p role="alert">{error}</p>}
          <button className="mp-primary" disabled={pending || !dirty}>
            {pending ? "저장 중…" : "상태와 메모 저장"}
          </button>
        </form>
      </div>
    </details>
  );
}

function Inbox({ reports }: { reports: boolean }) {
  const stageNames = reports ? reviewStages : quoteLabels;
  const [stage, setStage] = useState<Filter>();
  const [page, setPage] = useState<QuotePage>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = useRef(new Set<string>());
  const mark = useCallback((id: string, changed: boolean) => {
    if (changed) dirty.current.add(id);
    else dirty.current.delete(id);
  }, []);
  useEffect(() => {
    let active = true;
    read(reports)
      .then((result) => {
        if (active) setPage(result);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setPending(false);
      });
    const protect = (e: BeforeUnloadEvent) => {
      if (dirty.current.size) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => {
      active = false;
      window.removeEventListener("beforeunload", protect);
    };
  }, [reports]);
  async function load(filter?: Filter, more = false) {
    if (
      pending ||
      (!more &&
        dirty.current.size &&
        !confirm("저장하지 않은 상태와 메모가 있어요. 변경을 버리고 목록을 다시 불러올까요?"))
    )
      return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await read(reports, filter, more ? page?.next : undefined);
      setPage((current) =>
        more && current ? { ...result, items: [...current.items, ...result.items] } : result,
      );
      setStage(filter);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function saved(updated: Quote) {
    setPage(
      (old) =>
        old && {
          ...old,
          items: old.items
            .map((v) => (v.id === updated.id ? updated : v))
            .filter((v) => !stage || (stage === "priority" ? v.stage === "new" : stage === v.stage)),
        },
    );
    setNotice(updated.name + (reports ? " 신고" : " 문의") + "를 저장했어요. 현재 상태는 " + stageNames[updated.stage] + "입니다.");
  }
  return (
    <>
      <Link className="qm-back" href="/dashboard/admin">
        <ArrowLeft size={16} /> 운영 관리
      </Link>
      <header className="ops-head">
        <h1>{reports ? "게시물 신고" : "제작 견적 문의"}</h1>
        <button className="mp-quiet" disabled={pending} onClick={() => load(stage)}>
          <RefreshCw size={15} /> 새로고침
        </button>
      </header>
      <p className="ops-sub">
        {reports
          ? "우선 확인에서 긴급 신고와 권리 침해 요청을 모아 볼 수 있어요. 공개본을 자동으로 재검사하며 신고만으로 공개를 중지하지 않아요. 권리 침해 요청은 즉시 검토해 주세요. 당사자 통지와 공지, 공개 제한은 별도 조치가 필요해요."
          : "요금제 페이지에서 받은 문의예요. 연락 후 진행 상태를 저장해 주세요."}{" "}
        접수 후 {quoteDays}일간 보관해요.
      </p>
      <div className="qm-actions" role="group" aria-label={reports ? "신고 상태별 보기" : "문의 상태별 보기"}>
        {reports && (
          <button className="mp-quiet" aria-pressed={stage === "priority"} disabled={pending}
            onClick={() => load("priority")}>
            우선 확인
          </button>
        )}
        {[undefined, ...quoteStages].map((s) => (
          <button
            className="mp-quiet"
            key={s ?? "all"}
            aria-pressed={s === stage}
            disabled={pending}
            onClick={() => load(s)}
          >
            {s ? stageNames[s] : "전체"}
          </button>
        ))}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!pending && page && !page.items.length && (
        <p>이 상태의 {reports ? "신고가" : "견적 문의가"} 없어요.</p>
      )}
      <section aria-label={reports ? "신고 목록" : "견적 문의 목록"} aria-busy={pending}>
        {page?.items.map((item) => (
          <Entry key={item.id + ":" + item.revision} item={item} onSaved={saved} onDirty={mark} />
        ))}
      </section>
      {pending ? (
        <p role="status">{reports ? "신고를" : "문의를"} 불러오는 중…</p>
      ) : (
        page?.next && (
          <button className="mp-quiet" onClick={() => load(stage, true)}>
            더 보기
          </button>
        )
      )}
    </>
  );
}
export default function QuotesPage() {
  const reports = usePathname() === "/dashboard/admin/reports";
  const { admin, user } = useAuth();
  return (
    <>
      <SiteHeader />
      <main className="mp-plan mp-manage ops qm" id="main">
        <DashboardNav />
        {admin ? (
          <Inbox reports={reports} key={user?.uid + String(reports)} />
        ) : (
          <p role="alert">관리자만 이용할 수 있어요.</p>
        )}
      </main>
    </>
  );
}
