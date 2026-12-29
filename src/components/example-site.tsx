"use client";
import Link from "next/link";
import { GuideButton } from "./guide-button";
import type { BusinessExample } from "@/lib/examples";
import { BusinessTemplate } from "./business-template";
import "./example-site.css";

export function ExampleSite({ example }: { example: BusinessExample }) {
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
          <GuideButton source={example.slug} mode="example" className="example-use" />
          <GuideButton source={example.slug} mode="industry" className="button example-try" />
        </div>
      </aside>
      <div id="main">
        <BusinessTemplate content={example.content} ownerId="example" exampleImages={example.imageSources} />
      </div>
    </div>
  );
}
