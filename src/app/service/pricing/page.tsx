import { Pricing } from "@/components/plan-pages";
import { liveConfig } from "@/lib/server/toss-live-api";
import { SITE_ORIGIN } from "@/lib/brand";
import { MONTHLY_PRICE } from "@/lib/subscription";

export const metadata = {
  title: "홈페이지 제작 비용과 월 구독 요금제",
  description: `홈페이지를 첫 30일간 무료로 공개하고 이후 월 ${MONTHLY_PRICE}에 이용하세요. 디자인 편집, 링크와 QR 공유, 문의함, 일정 관리와 방문 통계가 포함됩니다.`,
  alternates: { canonical: SITE_ORIGIN + "/service/pricing" },
};
export default function Page() {
  // Fail the production build before advertising a misconfigured checkout.
  if (process.env.MODU_TOSS_MODE === "live") liveConfig();
  return <Pricing />;
}
