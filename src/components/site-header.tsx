"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { useAuth } from "./auth-provider";
import "./site-header.css";

export function BrandLogo() {
  return (
    <Link href="/" className="brand modu-logo" aria-label={`${BRAND.name} 메인`}>
      <svg aria-hidden="true" viewBox="0 0 36 30" fill="currentColor">
        <path d="M0 26 7 4h8L8 26zM10.5 26l7-22h8l-7 22zM21 26l7-22h8l-7 22z" />
      </svg>
      {BRAND.logoText}
    </Link>
  );
}

export function SiteHeader({ onStart }: { onStart?: () => void }) {
  const { user } = useAuth();
  const managementPage = ["/dashboard", "/dashboard/schedule", "/dashboard/inquiries","/dashboard/subscription","/dashboard/admin"].includes(
    usePathname() ?? "",
  );
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) menu.current?.querySelector("a")?.focus({ preventScroll: true });
  }, [open]);
  return (
    <header
      className="modu-header"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus({ preventScroll: true });
        }
      }}
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="modu-bar">
        <BrandLogo />
        <nav ref={menu} id="modu-menu" className={open ? "modu-nav open" : "modu-nav"} aria-label="주요 메뉴">
          {[
            ["examples", "사이트 예시"],
            ["how-it-works", "만드는 방법"],
            ["pricing", "요금제"],
            ["faq", "자주 묻는 질문"],
          ].map(([id, title]) => (
            <Link key={id} href={id === "pricing" ? "/service/pricing" : id === "examples" ? "/examples" : `/#${id}`} onClick={() => setOpen(false)}>
              {title}
            </Link>
          ))}
          {user && !managementPage && (
            <Link className="modu-mobile-schedule" href="/dashboard/schedule" onClick={() => setOpen(false)}>
              일정 관리
            </Link>
          )}
        </nav>
        <div className="modu-account">
          {user ? (
            <>
              {!managementPage && (
                <>
                  <Link className="modu-desktop-schedule" href="/dashboard/schedule">
                    일정 관리
                  </Link>
                  <Link href="/dashboard/inquiries">문의함</Link>
                </>
              )}
              <Link href="/dashboard" className="modu-small">
                내 사이트
              </Link>
            </>
          ) : (
            <>
              <Link href="/login">로그인</Link>
              {onStart ? (
                <button onClick={onStart} className="modu-small">
                  시작하기 <ArrowUpRight />
                </button>
              ) : (
                <Link className="modu-small" href="/signup?next=%2Fdashboard%2Feditor">
                  시작하기
                </Link>
              )}
            </>
          )}
          <button
            ref={trigger}
            className="modu-burger"
            aria-expanded={open}
            aria-controls="modu-menu"
            aria-label={open ? "메뉴 닫기" : "메뉴 열기"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
