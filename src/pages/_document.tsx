import { Html, Head, Main, NextScript } from "next/document";
export default function Document() {
  return (
    <Html lang="ko" data-scroll-behavior="smooth">
      <Head>
        <link rel="icon" href="/brand/mark.svg" type="image/svg+xml" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
