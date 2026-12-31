"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ChartNoAxesCombined,
  CreditCard,
  Files,
  Flag,
  Headphones,
  MessagesSquare,
  ReceiptText,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { ManagementFrame } from "@/components/management-frame";
import { api } from "@/lib/api-client";
import type { Overview } from "@/lib/subscription";

const base = "/dashboard/admin";
const links = [
  ["analytics", "수익·사용자 분석", base + "/analytics", ChartNoAxesCombined],
  ["members", "회원 관리", base, Users],
  ["sites", "회원 홈페이지", base + "?view=sites", Files],
  ["refunds", "환불 관리", base + "?view=refunds", ReceiptText],
  ["support", "고객센터 문의", base + "/support", Headphones],
  ["quotes", "제작 견적 문의", base + "/quotes", MessagesSquare],
  ["reports", "게시물 신고", base + "/reports", Flag],
  ["billing", "토스 결제 관리", base + "/billing", CreditCard],
] as const;
type Area = (typeof links)[number][0];

type Operations = {
  area: Area;
  site: string;
  filter: string;
  stats: Overview | null | undefined;
  refresh: () => Promise<void>;
  markDirty: (id: string, dirty: boolean) => void;
};
const OperationsContext = createContext<Operations | null>(null);
export function useOperations() {
  const context = useContext(OperationsContext);
  if (!context) throw Error("운영 화면에서만 사용할 수 있어요.");
  return context;
}

function PendingCount({ area, stats }: { area: Area; stats: Overview }) {
  const total = {
    quotes: stats.newQuotes,
    reports: stats.newReports,
    refunds: stats.pending + stats.approved,
    support: stats.pendingSupport,
    members: 0,
    analytics: 0,
    sites: 0,
    billing: 0,
  }[area];
  const priority = area === "reports" ? stats.priorityReports : 0;
  if (!total && !priority) return null;
  const count = (n: number) => n.toLocaleString("ko-KR") + "건";
  return (
    <span className="ops-badges">
      {!!total && (
        <span>
          {area === "refunds" ? "처리 대기 " : area === "support" ? "답변 대기 " : "신규 "}
          {count(total)}
        </span>
      )}
      {!!priority && <strong>우선 확인 {count(priority)}</strong>}
    </span>
  );
}

function AdminMenu({ close }: { close?: () => void }) {
  const { area, stats } = useOperations();
  return (
    <nav className="manager-links ops-nav" aria-label="운영 메뉴">
      <span className="ops-label">운영 관리</span>
      {links.map(([id, label, href, Icon]) => (
        <Link
          key={id}
          href={href}
          data-view={id}
          onClick={close}
          aria-current={id === area ? "page" : undefined}
        >
          <Icon size={19} strokeWidth={1.85} aria-hidden />
          <span className="ops-nav-label">{label}</span>
          {stats && <PendingCount area={id} stats={stats} />}
        </Link>
      ))}
      <Link className="ops-return" href="/dashboard" onClick={close}>
        <ArrowLeft size={19} aria-hidden />내 사이트
      </Link>
    </nav>
  );
}

function Workspace({ owner, children }: { owner: string; children: ReactNode }) {
  const path = usePathname();
  const params = useSearchParams();
  const view = params?.get("view");
  const area: Area =
    path === base
      ? view === "sites" || view === "refunds"
        ? view
        : "members"
      : (links.find(([, , href]) => href === path)?.[0] ?? "members");
  const site = params?.get("site") || "";
  const [stats, setStats] = useState<Overview | null>();
  const latest = useRef(0);
  const dirty = useRef(new Set<string>());
  const markDirty = useCallback((id: string, changed: boolean) => {
    if (changed) dirty.current.add(id);
    else dirty.current.delete(id);
  }, []);
  const refresh = useCallback(async () => {
    const request = ++latest.current;
    const data = await api<Overview>(
      "/api/admin",
      { method: "POST", body: JSON.stringify({ action: "overview" }) },
      owner,
    ).catch(() => null);
    if (request === latest.current) setStats(data);
  }, [owner]);
  useEffect(() => {
    void refresh();
  }, [refresh, area]);

  // The drawer is a portal. Capture its link clicks and the brand / logout
  // controls before either router navigation or drawer dismissal can occur.
  function protectNotes(event: MouseEvent<HTMLDivElement>) {
    if (!dirty.current.size || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target =
      event.target instanceof Element ? event.target.closest("a[href], .manager-account button") : null;
    if (
      !target ||
      (target instanceof HTMLAnchorElement &&
        (target.target === "_blank" || target.origin !== location.origin || target.href === location.href))
    )
      return;
    if (!window.confirm("저장하지 않은 상담 상태와 메모가 있어요. 변경을 버리고 이동할까요?")) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  const classes =
    area === "analytics"
      ? "ops analytics"
      : area === "billing"
        ? "toss-lab"
        : area === "support"
          ? "help-main"
          : "mp-plan mp-manage ops" + (area === "quotes" || area === "reports" ? " qm" : "");
  return (
    <OperationsContext.Provider value={{ area, site, filter: params?.get("filter") ?? "", stats, refresh, markDirty }}>
      <div onClickCapture={protectNotes}>
        <ManagementFrame
          className={classes}
          current="admin"
          navigation={(close) => <AdminMenu close={close} />}
        >
          {children}
        </ManagementFrame>
      </div>
    </OperationsContext.Provider>
  );
}

export function OperationsFrame({ children }: { children: ReactNode }) {
  const { admin, user } = useAuth();
  if (!admin || !user)
    return (
      <ManagementFrame current="home" className="ops-denied">
        <h1>운영 관리</h1>
        <p role="alert">관리자로 등록된 계정만 이용할 수 있어요.</p>
      </ManagementFrame>
    );
  return (
    <Workspace key={user.uid} owner={user.uid}>
      {children}
    </Workspace>
  );
}
