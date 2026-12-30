"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { useAuth } from "./auth-provider";
import "./site-header.css";

export function BrandLogo() {
  return (
    <Link href="/" className="brand modu-logo" aria-label={`${BRAND.logoText} ${BRAND.name} 메인`}>
      <svg aria-hidden="true" viewBox="0 0 64 64">
        <use href={BRAND.mark + "#mark"} />
      </svg>
      {BRAND.logoText}
    </Link>
  );
}

export function SiteHeader({ current }: { current?: "use-cases" }) {
  const { user } = useAuth();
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
            ["/examples", "사이트 예시"],
            ["/use-cases", "활용 사례"],
            ["/#how-it-works", "만드는 방법"],
            ["/service/pricing", "요금제"],
            ["/#faq", "자주 묻는 질문"],
          ].map(([href, title]) => (
            <Link
              key={href}
              href={href}
              aria-current={current && href === "/" + current ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              {title}
            </Link>
          ))}
        </nav>
        <div className="modu-account">
          {user ? (
            <Link href="/dashboard" className="modu-small" onClick={() => setOpen(false)}>
              내 사이트
            </Link>
          ) : (
            <Link href="/login">로그인</Link>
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
