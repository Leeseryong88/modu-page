import "@/components/visitor.css";
import "../management.css";
import "@fontsource-variable/noto-sans-kr";
import { AuthProvider } from "@/components/auth-provider";
import { ExampleGallery } from "@/components/example-gallery";
import { SITE_ORIGIN } from "@/lib/brand";

export const metadata = {
  title: "업종별 홈페이지 만들기 · 포트폴리오와 매장 디자인 예시",
  description:
    "꽃집과 카페부터 셰프, 디자이너, 프리다이빙 강사까지 예시를 살펴보고 내 업종에 맞는 홈페이지를 만들어 보세요.",
  alternates: { canonical: SITE_ORIGIN + "/examples" },
};

export default function ExamplesPage() {
  return (
    <AuthProvider>
      <ExampleGallery />
    </AuthProvider>
  );
}
