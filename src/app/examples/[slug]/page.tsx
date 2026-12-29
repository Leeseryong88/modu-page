import "@/components/visitor.css";
import "../../management.css";
import "@fontsource-variable/noto-sans-kr";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EXAMPLES, getExample } from "@/lib/examples";
import { AuthProvider } from "@/components/auth-provider";
import { ExampleSite } from "@/components/example-site";
import { starters } from "@/lib/starter";

function resolveExample(slug: string) {
  return starters.find((s) => s.example.slug === slug)?.example ?? getExample(slug);
}

export function generateStaticParams() {
  return EXAMPLES.map(({ slug }) => ({ slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const example = resolveExample((await params).slug);
  return {
    title: example ? `${example.category} 홈페이지 예시 — ${example.content.name}` : "홈페이지 예시",
    description: example?.summary,
    robots: { index: false, follow: true },
  };
}
export default async function ExamplePage({ params }: { params: Promise<{ slug: string }> }) {
  const example = resolveExample((await params).slug);
  if (!example) notFound();
  return <AuthProvider><ExampleSite example={example} /></AuthProvider>;
}
