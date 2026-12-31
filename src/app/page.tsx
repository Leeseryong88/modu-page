import { toDataURL } from "qrcode";
import { serviceOrigin } from "@/lib/domains";
import "@/components/visitor.css";
import "./management.css";
import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth-provider";
import "@fontsource-variable/noto-sans-kr";
import { Landing } from "@/components/landing";
import { BRAND, SITE_ORIGIN } from "@/lib/brand";
import { CARD_HEIGHT, CARD_WIDTH } from "@/lib/sharing";

const title = `${BRAND.name} | ${BRAND.tagline}`;
const description = "코딩 없이 만드는 나만의 홈페이지. 포트폴리오, 매장, 클래스 예시에서 사진과 글을 바꾸고 링크와 QR 코드로 공유하세요. 고객 문의와 예약도 한곳에서 관리할 수 있어요.";
const url = `${SITE_ORIGIN}/`;
const images = [{
  url: `${SITE_ORIGIN}/images/ismypage-share-v1.jpg`,
  type: "image/jpeg",
  width: CARD_WIDTH,
  height: CARD_HEIGHT,
  alt: `${BRAND.name}에서 사진과 글을 바꿔 완성할 수 있는 홈페이지 예시`,
}];

// Keep the service card local to the landing page. Each published profile has its own metadata.
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  verification: {
    google: "2R1BVGKgoBXExsfmrEh_GJeDXy4gUHrpPT--Jd1sXPA",
    other: { "naver-site-verification": "e21da3272ad1b723b1d0faaef186b32162221a43" },
  },
  alternates: { canonical: url },
  openGraph: { type: "website", locale: "ko_KR", siteName: BRAND.name, title, description, url, images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default async function Page() {
  // A printed code needs the public example URL even when testing on localhost.
  // It always opens the example, never the draft creation route.
  const code = await toDataURL(serviceOrigin + "/examples/interior", {
    errorCorrectionLevel: "M",
    margin: 4,
    scale: 8,
    color: { dark: "#163b32", light: "#fffef8" },
  });
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    url,
    name: BRAND.name,
    alternateName: BRAND.logoText,
    inLanguage: "ko-KR",
    description,
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }}
      />
      <AuthProvider><Landing qrCode={code} /></AuthProvider>
    </>
  );
}
