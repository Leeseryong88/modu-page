import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { BRAND, SITE_ORIGIN } from "@/lib/brand";
import "./globals.css";
export const metadata: Metadata = {
  icons: {
    icon: [
      { url: "/favicon.ico?v=ismypage1", sizes: "16x16 32x32 48x48" },
      { url: BRAND.mark, type: "image/svg+xml", sizes: "any" },
    ],
    apple: { url: "/brand/ismypage-apple.png", sizes: "180x180" },
  },
  metadataBase: new URL(SITE_ORIGIN),
  title: { default: `${BRAND.name} — ${BRAND.tagline}`, template: `%s | ${BRAND.name}` },
  description: BRAND.description,
};
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="ko" data-scroll-behavior="smooth"><body><a href="#main" className="skip-link">본문으로 건너뛰기</a>{children}{process.env.VERCEL && <Analytics />}</body></html>; }
