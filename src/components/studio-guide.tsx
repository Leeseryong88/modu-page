"use client";
import { useRef, useState } from "react";
import {
  ChevronRight,
  Check,
  ListChecks,
  PanelsTopLeft,
  Sparkles,
  Columns2,
  ImagePlus,
  History,
} from "lucide-react";
import { labelFor, type SitePart } from "@/lib/page-model";
import { mediaUrl } from "@/lib/media";
import type { SiteContent, SiteRecord } from "@/lib/schema";
import type { SampleItem } from "@/lib/sample-review";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import "./studio-guide.css";

function sampleText({ text, exampleName }: SampleItem, focusName: boolean) {
  if (!exampleName) return text;
  const index = text.indexOf(exampleName);
  const before = [...text.slice(0, index)];
  // Keep the beginning of short captions. For long descriptions, start at
  // the nearest word boundary so the name remains in view on small screens.
  const limit = focusName ? 16 : 6;
  const start = before.length > limit
    ? "…" + before.slice(-limit).join("").replace(/^\S+\s+/, "")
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
  const rows = active === "name"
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

type Props = {
  content: SiteContent;
  site: SiteRecord;
  samples: SampleItem[];
  disabled: boolean;
  changed: boolean;
  edit: (part: SitePart, path?: string) => void;
  preview: () => void;
  publish: () => void;
  design: () => void;
  photos: () => void;
  map: () => void;
  polish: () => void;
  compare: () => void;
  versions: () => void;
};
export function StudioGuide({
  content: c,
  site,
  samples,
  disabled,
  changed,
  edit,
  preview,
  publish,
  design,
  photos,
  map,
  polish,
  compare,
  versions,
}: Props) {
  const [open, setOpen] = useState(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  const hasLive = !!(site.published && site.status === "published");
  const own = (path: "name" | "tagline" | "hero") => !!c[path] && !samples.some((row) => row.path === path);
  const contact =
    !c.navigation?.hidden.includes("contact") &&
    (c.inquiryEnabled || !!c.phone || !!c.kakao || c.links.some((l) => !!l.url));
  const steps = [
    {
      title: "이름과 한 줄 소개",
      done: own("name") && own("tagline"),
      start: () => edit("hero", own("name") ? "tagline" : "name"),
    },
    {
      title: "대표 사진 또는 글 표지",
      done: own("hero") || !!(!c.hero && c.textCover),
      start: () => edit("hero", !c.hero ? undefined : "hero"),
    },
    { title: "디자인 선택", done: !!c.layout?.top, start: design },
    { title: "연락 방법 확인", done: contact, optional: true, start: () => edit("contact") },
    { title: hasLive ? "최신 내용 공개" : "사이트 공개", done: hasLive && !changed, start: publish },
  ];
  const count = steps.filter((s) => s.done).length;
  const total = steps.filter((s) => s.done || !s.optional).length;
  function run(action: () => void) {
    afterClose.current = action;
    setOpen(false);
  }
  return (
    <>
      <button
        type="button"
        className="guide-trigger"
        ref={trigger}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        disabled={disabled}
      >
        <ListChecks size={17} />
        <span>제작 안내</span>
        <b>
          {count}/{total}
        </b>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="studio-guide"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const next = afterClose.current;
            afterClose.current = undefined;
            if (next) next();
            else trigger.current?.focus({ preventScroll: true });
          }}
        >
          <DialogTitle>내 홈페이지 만들기</DialogTitle>
          <DialogDescription>
            원하는 항목부터 시작하세요. 공개 전까지 수정한 내용은 나에게만 보여요.
          </DialogDescription>
          <div className="guide-count">
            <span>제작 안내</span> {count} / {total}
          </div>
          <progress max={total} value={count} aria-label="제작 진행 상황" />
          <ol>
            {steps.map(({ title, start, done, optional }, i) => (
              <li key={title}>
                <button type="button" onClick={() => run(start)}>
                  <span data-done={done}>
                    {done ? (
                      <>
                        <Check size={15} />
                        <span className="sr-only">완료</span>
                      </>
                    ) : optional ? (
                      "–"
                    ) : (
                      Math.min(i + 1, total)
                    )}
                  </span>
                  {title}
                  {optional && <small>선택</small>}
                  <ChevronRight size={17} />
                </button>
              </li>
            ))}
          </ol>
          <SampleReview
            content={c}
            items={samples}
            ownerId={site.ownerId}
            edit={(part, path) => run(() => edit(part, path))}
          />
          <div className="guide-actions">
            <button onClick={() => run(photos)}>
              <ImagePlus />
              사진 자동 배치
            </button>
            <button onClick={() => run(polish)}>
              <Sparkles />
              디자인 다듬기
            </button>
            <button onClick={() => run(map)}>
              <PanelsTopLeft />
              전체 구성 보기
            </button>
            <button onClick={() => run(hasLive ? compare : preview)}>
              <Columns2 />
              {hasLive ? "공개본과 비교" : "미리보기"}
            </button>
            <button onClick={() => run(versions)}>
              <History />
              이전 버전
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
