import { Shell } from "@/components/plan-pages";
import { SITE_ORIGIN } from "@/lib/brand";
import { QuoteForm } from "./quote-form";
import "./quote.css";

export const metadata = {
  title: "맞춤 홈페이지 제작 견적 문의",
  description: "홈페이지 제작을 맡기거나 개인 도메인 연결, 추가 기능이 필요하신가요? 원하는 작업 내용을 남기시면 예상 일정과 견적을 안내해 드립니다.",
  alternates: { canonical: SITE_ORIGIN + "/service/quote" },
};
export default function QuotePage() {
  return (
    <Shell>
      <QuoteForm />
    </Shell>
  );
}
