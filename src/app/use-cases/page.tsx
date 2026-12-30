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
  "명함에 QR 코드 넣기, 공방 수업 예약 받기, 이력서에 포트폴리오 연결하기까지. 내 홈페이지를 활용하는 방법을 실제 예시로 살펴보세요.";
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
        url: SITE_ORIGIN + "/images/craft-materials.webp",
        alt: "시공 사례를 소개하는 인테리어 작업실의 도면과 견본",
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
