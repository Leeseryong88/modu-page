"use client";
import Link from "next/link";
import "./inquiries.css";
import { useAuth } from "./auth-provider";
import { usePathname } from "next/navigation";
import { CalendarDays, Inbox, PanelsTopLeft } from "lucide-react";
export function DashboardNav() {
  const { admin } = useAuth();
  const path = usePathname() ?? "";
  return (
    <nav className="dashboard-nav" aria-label="관리 메뉴">
      <Link href="/dashboard" aria-current={path === "/dashboard" ? "page" : undefined}>
        <PanelsTopLeft size={18} />
        홈페이지 관리
      </Link>
      <Link
        href="/dashboard/schedule"
        aria-current={path.startsWith("/dashboard/schedule") ? "page" : undefined}
      >
        <CalendarDays size={18} />
        일정 관리
      </Link>
      <Link
        href="/dashboard/inquiries"
        aria-current={path.startsWith("/dashboard/inquiries") ? "page" : undefined}
      >
        <Inbox size={18} />
        문의함
      </Link>
      <Link
        href="/dashboard/subscription"
        aria-current={path === "/dashboard/subscription" ? "page" : undefined}
      >
        구독 관리
      </Link>
      {admin && (
        <Link href="/dashboard/admin" aria-current={path === "/dashboard/admin" ? "page" : undefined}>
          운영 관리
        </Link>
      )}
    </nav>
  );
}
