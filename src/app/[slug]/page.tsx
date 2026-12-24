import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BusinessTemplate } from "@/components/business-template";
import { CARD_WIDTH, CARD_HEIGHT, shareInfo, shareImageFile } from "@/lib/sharing";
import { SITE_ORIGIN } from "@/lib/brand";
import { getPublicSite } from "@/lib/server/sites";
export const dynamic = "force-dynamic";
const readSite = cache(getPublicSite);
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const site = await readSite(slug);
  if (!site) return { title: "페이지를 찾을 수 없어요", robots: { index: false, follow: false } };
  const url = `${SITE_ORIGIN}/${slug}`;
  const { title, description, image } = shareInfo(site.content);
  const images = image ? [{
    url: `${url}/share/${shareImageFile(site)}`, type: "image/jpeg",
    width: CARD_WIDTH, height: CARD_HEIGHT, alt: title,
  }] : [];
  return {
    title: { absolute: title }, description, alternates: { canonical: url },
    openGraph: { type: "website", locale: "ko_KR", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const site = await readSite(slug); if (!site) notFound();
  return <div id="main"><BusinessTemplate content={site.content} ownerId={site.ownerId} slug={slug} /></div>;
}
