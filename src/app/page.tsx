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
const description = BRAND.description;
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
  return <AuthProvider><Landing qrCode={code} /></AuthProvider>;
}
