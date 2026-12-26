"use client";
import Link from "next/link";
import { useState } from "react";
import { starters } from "@/lib/starter";
import { QuickStart } from "./quick-start";
import type { BusinessExample } from "@/lib/examples";
import { exampleEditorHref } from "@/lib/start-path";
import { BusinessTemplate } from "./business-template";
import { Button } from "./ui/button";
import "./example-site.css";

export function ExampleSite({ example }: { example: BusinessExample }) {
  const index = starters.findIndex((s) => s.example.slug === example.slug);
  const [tryIt, setTryIt] = useState(false);
  return (
    <div className="example-page">
      <aside className="example-toolbar" aria-label="홈페이지 예시 안내">
        <div>
          <Link prefetch={false} href="/examples">
            예시 목록
          </Link>
          <span>
            <strong>{example.category} 예시</strong>
            <small>가상의 인물과 공간 · 체험용 예시</small>
          </span>
        </div>
        <div className="example-actions">
          <Link prefetch={false} href={exampleEditorHref(example.slug, index >= 0)}>
            이 예시로 시작하기
          </Link>
          {index >= 0 && <Button onClick={() => setTryIt(true)}>내 사진으로 보기</Button>}
        </div>
      </aside>
      <div id="main">
        <BusinessTemplate content={example.content} ownerId="example" exampleImages={example.imageSources} />
      </div>
      {tryIt && <QuickStart initial={index} close={() => setTryIt(false)} />}
    </div>
  );
}
