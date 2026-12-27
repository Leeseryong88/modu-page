import { Shell } from "@/components/plan-pages";
import { QuoteForm } from "./quote-form";
import "./quote.css";

export const metadata = { title: "맞춤 제작 견적 문의" };
export default function QuotePage() {
  return (
    <Shell>
      <QuoteForm />
    </Shell>
  );
}
