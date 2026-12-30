"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChartNoAxesColumn,
  CreditCard,
  Inbox,
  LogOut,
  Menu,
  PanelsTopLeft,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { BrandLogo } from "./site-header";
import { useAuth } from "./auth-provider";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./ui/dialog";
import "./management-frame.css";

const items = [
  ["home", "내 사이트", "/dashboard", PanelsTopLeft],
  ["schedule", "일정 관리", "/dashboard/schedule", CalendarDays],
  ["inquiries", "문의함", "/dashboard/inquiries", Inbox],
  ["stats", "방문 통계", "/dashboard?view=stats", ChartNoAxesColumn],
  ["subscription", "구독 관리", "/dashboard/subscription", CreditCard],
  ["settings", "사이트 설정", "/dashboard?view=settings", Settings],
] as const;
type Page = (typeof items)[number][0];

type MenuProps = {
  current: Page | "admin";
  navigation?: (close?: () => void) => ReactNode;
};

function ManagementMenu({ current, navigation, close }: MenuProps & { close?: () => void }) {
  const { user, admin, logout } = useAuth();
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  async function signOut() {
    if (leaving) return;
    setLeaving(true);
    setError("");
    try {
      await logout();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLeaving(false);
    }
  }
  return (
    <>
      <div className="manager-brand">
        <BrandLogo />
      </div>
      {navigation && admin ? (
        navigation(close)
      ) : (
        <nav className="manager-links" aria-label="관리 메뉴">
          {items.map(([id, label, href, Icon]) => (
            <Link
              key={id}
              href={href}
              onClick={close}
              data-view={id}
              aria-current={current === id ? "page" : undefined}
            >
              <Icon size={19} strokeWidth={1.85} aria-hidden />
              {label}
            </Link>
          ))}
          {admin && (
            <Link href="/dashboard/admin" onClick={close}>
              <ShieldCheck size={19} aria-hidden />
              운영 관리
            </Link>
          )}
        </nav>
      )}
      <div className="manager-account">
        <div>
          <UserRound size={17} aria-hidden />
          <span title={user?.email ?? undefined}>{user?.email || user?.displayName || "내 계정"}</span>
        </div>
        <button type="button" disabled={leaving} onClick={signOut}>
          <LogOut size={16} aria-hidden />
          로그아웃
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </>
  );
}

export function ManagementFrame({
  current,
  navigation,
  className,
  children,
}: MenuProps & {
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="manager-frame">
      <aside className="manager-rail">
        <ManagementMenu current={current} navigation={navigation} />
      </aside>
      <header className="manager-mobile">
        <BrandLogo />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button
              className="manager-trigger"
              type="button"
              aria-label={current === "admin" ? "운영 메뉴 열기" : "관리 메뉴 열기"}
            >
              <Menu size={20} aria-hidden />
              메뉴
            </button>
          </DialogTrigger>
          <DialogContent className="manager-drawer" aria-describedby={undefined}>
            <DialogTitle className="sr-only">{current === "admin" ? "운영 메뉴" : "관리 메뉴"}</DialogTitle>
            <ManagementMenu current={current} navigation={navigation} close={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      </header>
      <main id="main" className={"manager-main " + className}>
        {children}
      </main>
    </div>
  );
}
