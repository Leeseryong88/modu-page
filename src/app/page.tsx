import "@/components/visitor.css";
import "./management.css";
import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth-provider";
import "@fontsource-variable/noto-sans-kr";
import { Landing } from "@/components/landing";
import { BRAND, SITE_ORIGIN } from "@/lib/brand";
import { CARD_HEIGHT, CARD_WIDTH } from "@/lib/sharing";

const title = `${BRAND.name} | 퍼스널 브랜딩 사이트 만들기`;
const description = "내 소개와 포트폴리오, 수업 일정을 담은 홈페이지를 코딩 없이 만들고 링크 하나로 공유하세요.";
const url = `${SITE_ORIGIN}/`;
const images = [{
  url: `${SITE_ORIGIN}/images/modu-page-share-v1.jpg`,
  type: "image/jpeg",
  width: CARD_WIDTH,
  height: CARD_HEIGHT,
  alt: "모두의페이지에서 코딩 없이 만든 셰프와 크리에이티브 디렉터의 PC·모바일 홈페이지 예시",
}];

// Keep the service card local to the landing page. Each published profile has its own metadata.
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: url },
  openGraph: { type: "website", locale: "ko_KR", siteName: BRAND.name, title, description, url, images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function Page() {
  return <AuthProvider><Landing /></AuthProvider>;
}
