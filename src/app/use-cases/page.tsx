import "@/components/visitor.css";
import "@/components/showcase-gallery.css";
import "../management.css";
import "@fontsource-variable/noto-sans-kr";
import type { Metadata } from "next";
import { toDataURL } from "qrcode";
import { AuthProvider } from "@/components/auth-provider";
import { SiteHeader } from "@/components/site-header";
import { CompanyFooter } from "@/components/company-footer";
import { SITE_ORIGIN } from "@/lib/brand";
import { serviceOrigin } from "@/lib/domains";
import { SiteIdeas } from "./site-ideas";

const title = "홈페이지 활용 사례";
const description =
  "내 작업을 알리고 새 고객을 만나세요. 촬영 문의, 명함 QR을 통한 견적 상담, 공방 수업 예약, 이력서에 담는 포트폴리오까지 홈페이지 한 곳에서 시작할 수 있어요.";
const url = SITE_ORIGIN + "/use-cases";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    title,
    description,
    url,
    images: [
      {
        url: SITE_ORIGIN + "/images/use-cases/portrait-session.webp",
        width: 1774,
        height: 887,
        alt: "스튜디오에서 고객의 프로필 사진을 찍는 사진작가",
      },
    ],
  },
};

export default async function UseCasesPage() {
  // A printed code needs the public example URL even when testing on localhost.
  // It always opens the example, never the draft creation route.
  const code = await toDataURL(serviceOrigin + "/examples/interior", {
    errorCorrectionLevel: "M",
    margin: 4,
    scale: 8,
    color: { dark: "#163b32", light: "#fffef8" },
  });
  return (
    <AuthProvider>
      <div className="gallery-shell">
        <SiteHeader current="use-cases" />
        <SiteIdeas code={code} />
        <CompanyFooter />
      </div>
    </AuthProvider>
  );
}
