import "@/components/visitor.css";
import "../../management.css";
import "@fontsource-variable/noto-sans-kr";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EXAMPLES, getExample } from "@/lib/examples";
import { BRAND, SITE_ORIGIN } from "@/lib/brand";
import { AuthProvider } from "@/components/auth-provider";
import { ExampleSite } from "@/components/example-site";
import { designExample } from "@/lib/starter";

export function generateStaticParams() {
  return EXAMPLES.map(({ slug }) => ({ slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const example = designExample((await params).slug);
  if (!example) notFound();
  const title = example.category + " 홈페이지 만들기 · 디자인 예시";
  // Describe the template rather than advertising the fictional business in its preview.
  const summary = getExample(example.slug)?.summary ?? example.summary;
  const description = `${example.category} 홈페이지 체험용 예시입니다. ${summary} 이 디자인으로 내 홈페이지를 만들어 보세요.`;
  const url = SITE_ORIGIN + "/examples/" + example.slug;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website", locale: "ko_KR", siteName: BRAND.name, title, description, url,
      images: [{ url: example.hero, alt: example.category + " 홈페이지 예시" }],
    },
  };
}
export default async function ExamplePage({ params }: { params: Promise<{ slug: string }> }) {
  const example = designExample((await params).slug);
  if (!example) notFound();
  return <AuthProvider><ExampleSite example={example} /></AuthProvider>;
}
