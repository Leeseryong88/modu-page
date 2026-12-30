import Head from "next/head";
import { useEffect } from "react";
import { viewPermit } from "@/lib/server/view-permit";
import type { GetServerSideProps } from "next";
import { BusinessTemplate } from "@/components/business-template";
import { CARD_WIDTH, CARD_HEIGHT, shareInfo, shareImageFile } from "@/lib/sharing";
import { coverSizes, coverSource, mediaUrl } from "@/lib/media";
import { publicSiteUrl } from "@/lib/brand";
import { getPublicSite } from "@/lib/server/public-site";
import { visitorView } from "@/lib/visitor-view";
import type { PublicSite } from "@/lib/schema";

// This address is a complete document. It has no client-side route transitions.
// The production regression test checks both the script boundary and interaction.
export const config = { runtime: "nodejs", unstable_runtimeJS: false };
type Assets = Awaited<ReturnType<typeof import("../../scripts/build-visitor.mjs").buildVisitor>>;
const assets: Assets | undefined = process.env.NEXT_PUBLIC_VISITOR_ASSETS
  ? JSON.parse(process.env.NEXT_PUBLIC_VISITOR_ASSETS)
  : undefined;

type Props = { site: PublicSite; analytics: boolean; visits: string | null };
export const getServerSideProps: GetServerSideProps<Props, { slug: string }> = async ({ params, res, resolvedUrl }) => {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  const site = await getPublicSite(params?.slug ?? "");
  if (!site) return { notFound: true };
  if (site.slug !== params?.slug) {
    const url = new URL(publicSiteUrl(site.slug));
    url.search = new URL(resolvedUrl, url).search;
    url.searchParams.delete("slug");
    url.searchParams.delete("file");
    return { redirect: { destination: url.toString(), permanent: false } };
  }
  return {
    props: {
      site: { ...site, content: visitorView(site.content, site.exampleFields) },
      analytics: !!process.env.VERCEL,
      visits: site.statsEnabled ? viewPermit(site.slug) : null,
    },
  };
};

export default function PublicPage({ site, analytics, visits }: Props) {
  const { slug, content, ownerId } = site;
  useEffect(() => {
    if (!visits) return;
    let closed = false;
    let cleanup: (() => void) | undefined;
    void import("@/visitor/stats")
      .then(({ trackViews }) => {
        const root = document.getElementById("main");
        if (root && !closed) cleanup = trackViews(root, slug, visits);
      })
      .catch(() => {});
    return () => {
      closed = true;
      cleanup?.();
    };
  }, [visits, slug]);
  const url = publicSiteUrl(slug);
  const { title, description, image } = shareInfo(content);
  const srcSet = coverSource(ownerId, content, slug);
  const photo = image ? url + "/share/" + shareImageFile(site) : undefined;
  return (
    <>
      <Head>
        {content.hero && (
          <link
            rel="preload"
            as="image"
            fetchPriority="high"
            href={srcSet ? undefined : mediaUrl(ownerId, content.hero, slug)}
            imageSrcSet={srcSet}
            imageSizes={coverSizes(content)}
          />
        )}
        {assets?.imports.map((href) => (
          <link key={href} rel="modulepreload" href={href} fetchPriority="low" />
        ))}
        {site.exampleFields?.length ? <meta name="format-detection" content="telephone=no,email=no,address=no" /> : null}
        <title>{title || content.heroTitle || slug}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={url} />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="ko_KR" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={url} />
        <meta name="twitter:card" content={photo ? "summary_large_image" : "summary"} />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={description} />
        {photo && (
          <>
            <meta property="og:image" content={photo} />
            <meta property="og:image:type" content="image/jpeg" />
            <meta property="og:image:width" content={String(CARD_WIDTH)} />
            <meta property="og:image:height" content={String(CARD_HEIGHT)} />
            <meta property="og:image:alt" content={title} />
            <meta name="twitter:image" content={photo} />
          </>
        )}
      </Head>
      <div className="public-site" id="main">
        <BusinessTemplate content={content} ownerId={ownerId} slug={slug} />
      </div>
      {assets && (
        <script
          id="modu-visitor"
          src={assets.script}
          type="module"
          defer
          data-site={JSON.stringify({ slug, content, ownerId })}
          data-analytics={analytics ? "1" : undefined}
          data-visits={visits ?? undefined}
          data-font={content.designVersion ? undefined : assets.font}
        />
      )}
    </>
  );
}
