"use client";
import { useState } from "react";
import { labelFor, type SitePart } from "@/lib/page-model";
import { mediaUrl } from "@/lib/media";
import type { SiteContent } from "@/lib/schema";
import type { SampleItem } from "@/lib/sample-review";
import "./studio-guide.css";

function sampleText({ text, exampleName }: SampleItem, focusName: boolean) {
  if (!exampleName) return text;
  const index = text.indexOf(exampleName);
  const before = [...text.slice(0, index)];
  // Keep the beginning of short captions. For long descriptions, start at
  // the nearest word boundary so the name remains in view on small screens.
  const limit = focusName ? 16 : 6;
  const start =
    before.length > limit
      ? "…" +
        before
          .slice(-limit)
          .join("")
          .replace(/^\S+\s+/, "")
      : before.join("");
  return (
    <>
      {start}
      <mark>{exampleName}</mark>
      {text.slice(index + exampleName.length)}
    </>
  );
}

export function SampleReview({
  content,
  items,
  ownerId,
  edit,
}: {
  content: SiteContent;
  items: SampleItem[];
  ownerId: string;
  edit: (part: SitePart, path: string) => void;
}) {
  const names = items.filter((item) => item.exampleName);
  const [kind, setKind] = useState<"all" | "photo" | "text" | "name">(names.length ? "name" : "all");
  if (!items.length) return null;
  const parts = Array.from(new Set(items.map((row) => row.part)));
  const photos = items.filter((item) => item.image).length;
  const mixed = photos > 0 && photos < items.length;
  const available = kind === "name" ? names.length > 0 : mixed;
  const active = available ? kind : "all";
  const rows =
    active === "name"
      ? names
      : items.filter((item) => active === "all" || !!item.image === (active === "photo"));
  const groups = parts
    .map((part) => ({
      part,
      entries: rows.filter((row) => row.part === part),
    }))
    .filter((group) => group.entries.length);
  return (
    <details className="sample-review">
      <summary>
        예시 확인 · {parts.length}개 영역
        <span className="sample-expand">위치 보기</span>
        <span className="sample-collapse">접기</span>
        {names.length > 0 && <strong>예시 이름이 {names.length}곳에 남아 있어요</strong>}
      </summary>
      <p>
        {active === "name"
          ? "표시된 이름을 확인하고 바꿀 문구를 누르세요."
          : "바꿀 글이나 사진을 누르세요. 그대로 둘 내용은 건너뛰어도 돼요."}
      </p>
      {(mixed || names.length > 0) && (
        <div className="sample-filter" role="group" aria-label="예시 종류">
          {names.length > 0 && (
            <button type="button" aria-pressed={active === "name"} onClick={() => setKind("name")}>
              이름 {names.length}
            </button>
          )}
          <button type="button" aria-pressed={active === "all"} onClick={() => setKind("all")}>
            전체
          </button>
          {mixed && (
            <>
              <button type="button" aria-pressed={active === "photo"} onClick={() => setKind("photo")}>
                사진 {photos}
              </button>
              <button type="button" aria-pressed={active === "text"} onClick={() => setKind("text")}>
                글 {items.length - photos}
              </button>
            </>
          )}
        </div>
      )}
      <div key={active} className="sample-scroll" data-short={rows.length <= 6} data-kind={active}>
        {groups.map(({ part, entries }, i) => (
          <details key={part} open={i === 0 || rows.length <= 6}>
            <summary>
              {labelFor(content, part)} <span>{entries.length}곳</span>
            </summary>
            {entries.map((row) => (
              <button type="button" key={row.path} onClick={() => edit(part, row.path)}>
                {row.image && (
                  <img
                    alt=""
                    loading="lazy"
                    width={40}
                    height={40}
                    src={mediaUrl(ownerId, row.image) + "?size=thumb"}
                  />
                )}
                <span>
                  <b>{row.label}</b>
                  {sampleText(row, active === "name")}
                </span>
                <em>{row.image ? "교체" : "수정"}</em>
              </button>
            ))}
          </details>
        ))}
      </div>
    </details>
  );
}
