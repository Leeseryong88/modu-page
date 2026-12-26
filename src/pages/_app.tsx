import type { AppProps } from "next/app";
import type { PublicSite } from "@/lib/schema";
import { Analytics } from "@vercel/analytics/react";
import "@/app/globals.css";
import { useEffect } from "react";
import "@/components/visitor.css";

type VisitorProps = { site?: PublicSite; analytics?: boolean };

export default function VisitorApp({ Component, pageProps }: AppProps<VisitorProps>) {
  const useOriginalFont = pageProps.site && !pageProps.site.content.designVersion;
  useEffect(() => {
    // Preserve the original face on existing designs without blocking the cover
    // or downloading the legacy font catalog for new sites.
    if (useOriginalFont)
      void import("@fontsource-variable/noto-sans-kr/index.css").catch(() => {
        // System Korean fonts remain available if the stylesheet cannot be fetched.
      });
  }, [useOriginalFont]);
  return (
    <>
      <a href="#main" className="skip-link visitor-skip">
        본문으로 건너뛰기
      </a>
      <Component {...pageProps} />
      {pageProps.analytics && <Analytics />}
    </>
  );
}
