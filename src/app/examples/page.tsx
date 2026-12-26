import "@/components/visitor.css";
import "../management.css";
import "@fontsource-variable/noto-sans-kr";
import { AuthProvider } from "@/components/auth-provider";
import { ExampleGallery } from "@/components/example-gallery";
import { SITE_ORIGIN } from "@/lib/brand";

export const metadata = {
  title: "사이트 예시 둘러보기",
  description:
    "꽃집과 카페부터 셰프, 디자이너, 프리다이빙 강사까지 업종별 홈페이지를 내 사진으로 비교해 보세요.",
  alternates: { canonical: SITE_ORIGIN + "/examples" },
};

export default function ExamplesPage() {
  return (
    <AuthProvider>
      <ExampleGallery />
    </AuthProvider>
  );
}
