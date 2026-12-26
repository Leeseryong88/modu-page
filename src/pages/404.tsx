import Head from "next/head";
import NotFound from "@/app/not-found";

export default function VisitorNotFound() {
  return (
    <>
      <Head>
        <title>페이지를 찾을 수 없어요</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <NotFound />
    </>
  );
}
