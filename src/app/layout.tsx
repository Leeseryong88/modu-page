import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { BRAND, SITE_ORIGIN } from "@/lib/brand";
import "./globals.css";
export const metadata: Metadata = { icons: { icon:"/brand/mark.svg" }, metadataBase: new URL(SITE_ORIGIN), title: { default: `${BRAND.name} — 전문가를 위한 퍼스널 브랜딩 사이트`, template: `%s | ${BRAND.name}` }, description: BRAND.description };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="ko" data-scroll-behavior="smooth"><body><a href="#main" className="skip-link">본문으로 건너뛰기</a>{children}{process.env.VERCEL && <Analytics />}</body></html>; }
