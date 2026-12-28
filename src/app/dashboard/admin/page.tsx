"use client";
import { publicSiteUrl } from "@/lib/brand";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { SiteHeader } from "@/components/site-header";
import { DashboardNav } from "@/components/dashboard-nav";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { api } from "@/lib/api-client";
import {
  labels,
  memberFilters,
  type Directory,
  type Member,
  type MemberFilter,
  type Overview,
} from "@/lib/subscription";
import { MemberDetail } from "./member-detail";
import "./operations.css";

const metrics = [
  ["members", Users],
  ["trials", Ticket],
  ["ending", CalendarClock],
  ["restricted", ShieldAlert],
  ["pending", Clock3],
  ["approved", CircleDollarSign],
] as const;
const refunds = { pending: "환불 검토", approved: "지급 대기", settled: "지급 확인", rejected: "환불 반려" };
const shortDate = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const fmt = (n: number) => n.toLocaleString("ko-KR");
const request = <T,>(payload: object) =>
  api<T>("/api/admin", { method: "POST", body: JSON.stringify(payload) });
const list = (filter: MemberFilter, cursor?: string, search = "") =>
  request<Directory>({ action: "list", filter, cursor, search });
const readStats = () => request<Overview>({ action: "overview" }).catch(() => null);

function MemberRow({ member: m, filter, open }: { member: Member; filter: MemberFilter; open: () => void }) {
  const refund = m.refund;
  const showRefund =
    refund && (refund.status === "pending" || refund.status === "approved" || filter === refund.status);
  return (
    <div className="ops-member">
      <button className="ops-row" onClick={open}>
        <span className="ops-account">
          <strong>{m.email || m.uid}</strong>
          <small>
            {m.admin ? "관리자 · " : ""}
            {m.publicName && m.publicName + " · "}
            {m.slug ? publicSiteUrl(m.slug).replace(/^https?:\/\//, "") : "주소 없음"} · {m.live ? "공개 중" : "비공개"}
          </small>
        </span>
        <span>
          <span className="ops-chip" data-state={m.state}>
            {labels[m.state]}
          </span>
        </span>
        <span className="ops-time">
          {filter === "sites" && m.publishedAt ? (
            shortDate.format(Date.parse(m.publishedAt)) + " 발행"
          ) : showRefund ? (
            <>
              <strong>
                {refunds[refund.status]} · {fmt(refund.amount)}원
              </strong>
              <small>{shortDate.format(refund.requested)} 신청</small>
            </>
          ) : filter === "members" && m.agreedAt ? (
            shortDate.format(m.agreedAt) + " 동의"
          ) : filter === "trials" && m.trialAt ? (
            shortDate.format(m.trialAt) + " 체험 시작"
          ) : m.end ? (
            shortDate.format(m.end) + (m.renew ? " 갱신 예정" : " 이용 기한")
          ) : m.agreedAt ? (
            shortDate.format(m.agreedAt) + " 동의"
          ) : (
            "약관 동의 전"
          )}
        </span>
        <ChevronRight size={17} aria-hidden />
      </button>
      {m.live && m.slug && (
        <a
          href={publicSiteUrl(m.slug)}
          className="ops-view"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={(m.publicName || m.slug) + " 홈페이지 보기 (새 창)"}
        >
          홈페이지 보기 <ExternalLink size={15} />
        </a>
      )}
    </div>
  );
}

function Workspace() {
  const [stats, setStats] = useState<Overview | null>();
  const [data, setData] = useState<Directory>();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<MemberFilter>("all");
  const [pages, setPages] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [member, setMember] = useState<Member>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [detailError, setDetailError] = useState("");
  const lastFocus = useRef<HTMLElement | null>(null);
  const results = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const site = new URLSearchParams(location.search).get("site");
    Promise.all([
      readStats(),
      list("all"),
      site && /^[a-z0-9-]{3,30}$/.test(site) ? list("all", undefined, "/" + site) : undefined,
    ])
      .then(([counts, items, selected]) => {
        if (active) {
          setStats(counts);
          setData(items);
          if (selected?.items[0]) setMember(selected.items[0]);
          else if (selected) setError("현재 이 주소를 사용하는 회원이 없어요.");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function load(next: MemberFilter, stack: string[] = [], refresh = false, focus = false) {
    setBusy(true);
    setError("");
    try {
      const [items, counts] = await Promise.all([
        list(next, stack.at(-1)),
        refresh || !stats ? readStats() : undefined,
      ]);
      if (counts !== undefined) setStats(counts);
      setFilter(next);
      setData(items);
      setPages(stack);
      setText("");
      if (focus) results.current?.focus();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function find(value: string) {
    if (busy || !value.trim()) return;
    lastFocus.current = document.activeElement as HTMLElement;
    setBusy(true);
    setError("");
    setNotice("");
    setDetailError("");
    try {
      const hit = (await list("all", undefined, value.trim())).items[0];
      if (hit) setMember(hit);
      else setError("일치하는 계정이 없어요. 이메일 전체, UID 또는 /사이트주소를 확인해 주세요.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reloadMember(message: string) {
    if (!member) return;
    setNotice(message);
    setDetailError("");
    panel.current?.scrollTo({ top: 0 });
    setSaving(true);
    try {
      const [hit] = await Promise.all([list("all", undefined, member.uid), load(filter, pages, true)]);
      if (!hit.items[0]) throw Error("회원 정보가 없습니다.");
      setMember(hit.items[0]);
    } catch {
      setDetailError("최신 정보를 가져오지 못했어요. 다시 조회해 주세요.");
    } finally {
      setSaving(false);
    }
  }
  const isRefund = Object.hasOwn(refunds, filter);
  const info =
    filter === "sites"
      ? "최근 발행 순서예요. 현재 공개된 홈페이지는 새 창에서 볼 수 있어요."
      : isRefund
        ? "회원별 최근 신청을 접수 시각이 이른 순서로 표시해요."
        : filter === "all"
          ? "약관 동의 전 계정도 포함해요."
          : filter === "members" || filter === "trials"
            ? "최근 기록부터 표시해요."
            : filter === "restricted"
              ? "제한을 해제해도 자동으로 공개되지 않아요."
              : "기한이 가까운 순서예요. 공개가 제한된 계정과 갱신 예정 계정도 포함해요.";
  return (
    <>
      <header className="ops-head">
        <h1>운영 관리</h1>
        <button className="mp-quiet" disabled={busy} onClick={() => load(filter, pages, true)}>
          <RefreshCw size={15} aria-hidden /> 새로고침
        </button>
      </header>
      <div className="ops-queues">
        <button className="ops-quotes" disabled={busy} onClick={() => load("sites", [], false, true)}>
          회원 홈페이지 보기 <ChevronRight size={18} aria-hidden />
        </button>
        <Link className="ops-quotes" href="/dashboard/admin/quotes">
          제작 견적 문의
          {stats && <span>신규 {fmt(stats.newQuotes)}건</span>}
          <ChevronRight size={18} aria-hidden />
        </Link>
        <Link className="ops-quotes" href="/dashboard/admin/reports">
          게시물 신고
          {stats && <span>{stats.priorityReports > 0 ? "우선 확인 " + fmt(stats.priorityReports) + "건 · " : ""}신규 {fmt(stats.newReports)}건</span>}
          <ChevronRight size={18} aria-hidden />
        </Link>
      </div>
      <p className="ops-sub">
        환불 승인 후 카드 취소와 지급 확인은 별도로 처리해 주세요.{" "}
        <Link href="/dashboard/admin/billing" style={{ textDecoration: "underline", fontWeight: 600 }}>
          토스 결제 관리
        </Link>
      </p>
      {stats === null && (
        <p role="alert">
          현황 집계를 불러오지 못했어요. 회원 조회는 계속 이용할 수 있어요. 위의 새로고침으로 다시 확인하세요.
        </p>
      )}
      {stats && (
        <section aria-label="운영 현황" className="ops-stats">
          {metrics.map(([key, Icon]) => {
            const money =
              key === "pending" ? stats.pendingAmount : key === "approved" ? stats.approvedAmount : null;
            return (
              <button
                key={key}
                aria-pressed={key === filter}
                disabled={busy}
                className={money !== null && stats[key] ? "ops-priority" : ""}
                onClick={() => load(key, [], true)}
              >
                <span>
                  <Icon size={16} aria-hidden />
                  {memberFilters[key]} <ChevronRight size={14} aria-hidden />
                </span>
                <b>
                  {fmt(stats[key])}
                  <small>{money === null ? "명" : "건"}</small>
                </b>
                {money !== null && <small>{fmt(money)}원</small>}
              </button>
            );
          })}
        </section>
      )}
      <form
        className="ops-search"
        onSubmit={(e) => {
          e.preventDefault();
          void find(text);
        }}
      >
        <input
          type="search"
          aria-label="회원 검색"
          autoComplete="off"
          maxLength={254}
          placeholder="이메일 전체, UID 또는 /사이트주소"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button disabled={busy || !text.trim()} className="mp-primary">
          <Search size={17} aria-hidden />
          조회
        </button>
      </form>
      {error && (
        <p role="alert">
          {error}{" "}
          <button disabled={busy} className="mp-quiet" onClick={() => load(filter, pages, true)}>
            목록 다시 읽기
          </button>
        </p>
      )}
      <section aria-busy={busy} className="ops-list" aria-label="회원 목록">
        <div className="ops-head">
          <h2 tabIndex={-1} ref={results}>
            {memberFilters[filter]}
          </h2>
          <div className="ops-filters">
            {filter !== "all" && (
              <button disabled={busy} onClick={() => load("all")}>
                전체 목록
              </button>
            )}
            <select
              aria-label="회원 분류"
              value={filter}
              disabled={busy}
              onChange={(e) => load(e.target.value as MemberFilter)}
            >
              {Object.entries(memberFilters).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="ops-sub">{info}</p>
        {busy && (
          <span role="status" className={data ? "sr-only" : undefined}>
            불러오는 중…
          </span>
        )}
        <fieldset disabled={busy}>
          {data?.items.map((m) => (
            <MemberRow key={m.uid} member={m} filter={filter} open={() => find(m.uid)} />
          ))}
        </fieldset>
        {!busy && !data?.items.length && !error && (
          <p className="ops-empty">{isRefund ? "해당하는 환불 건이 없어요." : "해당하는 회원이 없어요."}</p>
        )}
        {data && (
          <footer>
            <small>{stats && shortDate.format(stats.at) + " 현황 기준 · 한국 시간"}</small>
            {!!(pages.length || data.next) && (
              <div>
                <button
                  disabled={busy || !pages.length}
                  onClick={() => load(filter, pages.slice(0, -1), false, true)}
                >
                  <ArrowLeft size={15} />
                  이전
                </button>
                <span>{pages.length + 1}쪽</span>
                <button
                  disabled={busy || !data.next}
                  onClick={() => data.next && load(filter, [...pages, data.next], false, true)}
                >
                  다음
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
          </footer>
        )}
      </section>
      {member && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v && !saving) setMember(undefined);
          }}
        >
          <DialogContent
            ref={panel}
            className="mp-plan mp-manage ops-panel"
            onInteractOutside={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (lastFocus.current?.isConnected) lastFocus.current.focus();
              else results.current?.focus();
            }}
          >
            <DialogTitle className="selectable">{member.email || member.uid}</DialogTitle>
            <DialogDescription>
              회원 상세 · {labels[member.state]} · {member.live ? "공개 중" : "비공개"}
            </DialogDescription>
            {notice && (
              <p className="ops-saved" role="status">
                {notice}
              </p>
            )}
            {detailError ? (
              <p role="alert">
                {detailError}{" "}
                <button className="mp-quiet" onClick={() => reloadMember(notice)}>
                  다시 조회
                </button>
              </p>
            ) : (
              <MemberDetail
                key={member.uid + ":" + member.version}
                user={member}
                refresh={reloadMember}
                busy={saving}
                setBusy={setSaving}
                clearNotice={() => setNotice("")}
              />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export default function AdminPage() {
  const { admin, user } = useAuth();
  return (
    <>
      <SiteHeader />
      <main className="mp-plan mp-manage ops" id="main">
        <DashboardNav />
        {admin ? <Workspace key={user?.uid} /> : <p role="alert">관리자로 등록된 계정만 이용할 수 있어요.</p>}
      </main>
    </>
  );
}
