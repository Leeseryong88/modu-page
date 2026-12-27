import { Html, Head, Main, NextScript } from "next/document";
import { BRAND } from "@/lib/brand";
export default function Document() {
  return (
    <Html lang="ko" data-scroll-behavior="smooth">
      <Head>
        <link rel="icon" href="/favicon.ico?v=ismypage1" sizes="16x16 32x32 48x48" />
        <link rel="icon" href={BRAND.mark} type="image/svg+xml" sizes="any" />
        <link rel="apple-touch-icon" href="/brand/ismypage-apple.png" sizes="180x180" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
