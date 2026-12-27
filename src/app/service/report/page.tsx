import { Shell } from "@/components/plan-pages";
import { ReportForm } from "./report-form";
import "../quote/quote.css";

export const metadata = { title: "홈페이지 신고 및 권리 보호", robots: { index: false, follow: false } };
export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string | string[] }>;
}) {
  const site = (await searchParams).site;
  const slug = typeof site === "string" && /^[a-z0-9-]{3,30}$/.test(site) ? site : "";
  return (
    <Shell>
      <ReportForm key={slug} slug={slug} />
    </Shell>
  );
}
