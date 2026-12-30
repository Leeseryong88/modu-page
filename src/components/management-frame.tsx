"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CalendarDays,
  CalendarCheck2,
  ChartNoAxesColumn,
  CreditCard,
  Headphones,
  Inbox,
  LogOut,
  Menu,
  PanelsTopLeft,
  Settings,
  Share2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { BookingMenu } from "@/lib/bookings";
import { api } from "@/lib/api-client";
import { BrandLogo } from "./site-header";
import { useAuth } from "./auth-provider";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./ui/dialog";
import "./management-frame.css";

const items = [
  ["home", "내 사이트", "/dashboard", PanelsTopLeft],
  ["schedule", "일정 관리", "/dashboard/schedule", CalendarDays],
  ["bookings", "예약 관리", "/dashboard/bookings", CalendarCheck2],
  ["inquiries", "문의함", "/dashboard/inquiries", Inbox],
  ["stats", "방문 통계", "/dashboard?view=stats", ChartNoAxesColumn],
  ["sharing", "SNS 공유설정", "/dashboard?view=sharing", Share2],
  ["subscription", "구독 관리", "/dashboard/subscription", CreditCard],
  ["settings", "사이트 설정", "/dashboard?view=settings", Settings],
] as const;
type Page = (typeof items)[number][0];

type MenuProps = {
  current: Page | "admin" | "support";
  navigation?: (close?: () => void) => ReactNode;
};

function useBookingMenu(uid?: string) {
  const [value, setValue] = useState<BookingMenu & { uid: string }>();
  useEffect(() => {
    if (!uid) return;
    let request: AbortController | undefined;
    const reload = () => {
      request?.abort();
      const { signal } = (request = new AbortController());
      api<BookingMenu>("/api/bookings?view=menu", { signal }, uid)
        .then((menu) => {
          if (!signal.aborted) setValue({ ...menu, uid });
        })
        .catch(() => {});
    };
    reload();
    window.addEventListener("focus", reload);
    window.addEventListener("bookings-updated", reload);
    return () => {
      request?.abort();
      window.removeEventListener("focus", reload);
      window.removeEventListener("bookings-updated", reload);
    };
  }, [uid]);
  return value?.uid === uid ? value : undefined;
}

function useUnreadReplies(uid?: string) {
  const [replies, setReplies] = useState<{ uid: string; count: number }>();
  useEffect(() => {
    if (!uid) return;
    let request: AbortController | undefined;
    const reload = () => {
      request?.abort();
      const { signal } = (request = new AbortController());
      api<{ count: number }>(
        "/api/support",
        {
          method: "POST",
          signal,
          body: JSON.stringify({ action: "unread" }),
        },
        uid,
      )
        .then(({ count }) => {
          if (!signal.aborted) setReplies({ uid, count });
        })
        .catch(() => {}); // A badge failure shouldn't block the dashboard.
    };
    reload();
    window.addEventListener("focus", reload);
    window.addEventListener("support-updated", reload);
    return () => {
      request?.abort();
      window.removeEventListener("focus", reload);
      window.removeEventListener("support-updated", reload);
    };
  }, [uid]);
  return replies && replies.uid === uid ? replies.count : 0;
}

function ManagementMenu({
  current,
  navigation,
  close,
  unread,
  bookings,
}: MenuProps & { close?: () => void; unread: number; bookings?: BookingMenu }) {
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
          {items
            .filter(([id]) => id !== "bookings" || bookings?.enabled || current === "bookings")
            .map(([id, label, href, Icon]) => (
              <Link
                key={id}
                href={href}
                onClick={close}
                data-view={id}
                aria-current={current === id ? "page" : undefined}
              >
                <Icon size={19} strokeWidth={1.85} aria-hidden />
                {label}
                {id === "bookings" && !!bookings?.pending && (
                  <b aria-label={"확인 대기 " + bookings.pending + "건"}>
                    {bookings.pending > 99 ? "99+" : bookings.pending}
                  </b>
                )}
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
        {!navigation && (
          <Link
            href="/dashboard/support"
            onClick={close}
            aria-current={current === "support" ? "page" : undefined}
          >
            <Headphones size={17} aria-hidden />
            고객센터
            {unread > 0 && <b aria-label={"새 답변 " + unread + "건"}>{unread > 99 ? "99+" : unread}</b>}
          </Link>
        )}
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
  const { user } = useAuth();
  const bookings = useBookingMenu(navigation ? undefined : user?.uid);
  const unread = useUnreadReplies(navigation ? undefined : user?.uid);
  return (
    <div className="manager-frame">
      <aside className="manager-rail">
        <ManagementMenu bookings={bookings} unread={unread} current={current} navigation={navigation} />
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
              {(unread > 0 || !!bookings?.pending) && <span className="manager-notice" aria-hidden />}
            </button>
          </DialogTrigger>
          <DialogContent className="manager-drawer" aria-describedby={undefined}>
            <DialogTitle className="sr-only">{current === "admin" ? "운영 메뉴" : "관리 메뉴"}</DialogTitle>
            <ManagementMenu
              bookings={bookings}
              unread={unread}
              current={current}
              navigation={navigation}
              close={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      </header>
      <main id="main" className={"manager-main " + className}>
        {children}
      </main>
    </div>
  );
}
