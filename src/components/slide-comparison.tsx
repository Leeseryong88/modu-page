"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Check, RotateCcw } from "lucide-react";
import { COLORS } from "@/lib/brand";
import { type SiteContent } from "@/lib/schema";
import { mediaUrl } from "@/lib/media";
import {
  applyCoverLayout,
  applyStudioDesign,
  studioDesigns,
  labelFor,
  kindFor,
  sectionView,
  type SitePart,
} from "@/lib/site-structure";
import { updateSection } from "@/lib/section-edit";
import { BusinessTemplate } from "./business-template";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import { LayoutSketch, layouts, SlideSurface, type Design } from "./site-builder";
import { ProfileCover } from "./profile-cover";
import { PhotoColor } from "./photo-color";

export type CompareRequest = { kind: "design"; suggestion?: Design } | { kind: "layout"; part: SitePart };

// Each pane is the actual visitor renderer, scaled equally. The owner can
// scroll either one and inspect the rest of the page with both panes aligned.
function ComparisonPane({
  content,
  owner,
  width,
  part,
  after,
}: {
  content: SiteContent;
  owner: string;
  width: number;
  part?: SitePart;
  after: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = host.current;
    if (!view) return;
    const measure = () => {
      if (view.clientWidth)
        view.style.setProperty("--preview-zoom", String(Math.min(view.clientWidth / width, 1)));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    measure();
    return () => observer.disconnect();
  }, [width]);
  return (
    <section className="comparison-pane" data-version={after ? "after" : "before"}>
      <h3>{after ? "변경 후" : "현재 모습"}</h3>
      <div
        ref={host}
        className="comparison-scroll"
        tabIndex={0}
        role="region"
        aria-label={after ? "변경 후 미리보기" : "현재 모습 미리보기"}
        onScroll={(e) => {
          const el = e.currentTarget;
          const sibling = el.parentElement?.parentElement?.querySelector<HTMLElement>(
            '[data-version="' + (after ? "before" : "after") + '"] .comparison-scroll',
          );
          if (!sibling?.clientHeight || el.scrollHeight <= el.clientHeight) return;
          const y =
            ((sibling.scrollHeight - sibling.clientHeight) * el.scrollTop) /
            (el.scrollHeight - el.clientHeight);
          if (Math.abs(sibling.scrollTop - y) > 1) sibling.scrollTop = y;
        }}
      >
        <div inert className="comparison-page" style={{ width }}>
          <BusinessTemplate content={content} ownerId={owner} preview allPages previewPart={part} />
        </div>
      </div>
    </section>
  );
}

export function SlideComparison({
  request,
  content,
  owner,
  width,
  close,
  restoreFocus,
  apply,
}: {
  request: CompareRequest;
  content: SiteContent;
  owner: string;
  width: number;
  close: () => void;
  restoreFocus: () => void;
  apply: (next: SiteContent) => void;
}) {
  const design = request.kind === "design";
  const part = design ? undefined : request.part;
  const kind = part && kindFor(content, part);
  const [after, showAfter] = useState(true);
  const [draft, setDraft] = useState(() =>
    design && request.suggestion ? applyStudioDesign(content, request.suggestion) : content,
  );
  const view = sectionView(draft, part ?? "hero");
  const title = design ? "홈페이지 디자인" : labelFor(content, request.part) + " 배치";
  const field =
    kind && kind in layouts
      ? (
          {
            about: "aboutLayout",
            projects: "gallery",
            services: "serviceLayout",
            reviews: "reviewLayout",
          } as const
        )[kind as keyof typeof layouts]
      : undefined;
  const choices = field ? layouts[kind as keyof typeof layouts] : undefined;
  const changed = JSON.stringify(content) !== JSON.stringify(draft);
  const change = (update: (c: SiteContent) => SiteContent) => {
    showAfter(true);
    setDraft(update);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="slide-comparison"
        data-compare={request.kind}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <div className="comparison-header">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {design ? "내 글과 사진으로 전체 디자인을 비교하세요." : "선택한 슬라이드만 바뀌어요."} 적용을
            누르면 편집 화면에 반영돼요.
          </DialogDescription>
        </div>
        <div className="comparison-switch">
          <button aria-pressed={!after} onClick={() => showAfter(false)}>
            현재 모습
          </button>
          <button aria-pressed={after} onClick={() => showAfter(true)}>
            변경 후
          </button>
        </div>
        <div className="comparison-stage" data-show={after ? "after" : "before"}>
          <ComparisonPane content={content} owner={owner} width={width} part={part} after={false} />
          <ArrowRight aria-hidden size={18} />
          <ComparisonPane content={draft} owner={owner} width={width} part={part} after />
        </div>
        <div className="comparison-choices">
          {!choices && (
            <div className="style-list">
              {studioDesigns.map((preset) => {
                const selected =
                  preset.id === (design ? (draft.layout.theme ?? draft.layout.top) : draft.layout.top);
                return (
                  <div className="style-card" key={preset.id}>
                    <button
                      type="button"
                      data-preset={preset.id}
                      aria-pressed={selected}
                      aria-label={preset.name + (design ? " 디자인" : " 표지")}
                      title={preset.hint}
                      onClick={() =>
                        change((old) =>
                          design ? applyStudioDesign(old, preset) : applyCoverLayout(old, preset.id),
                        )
                      }
                    >
                      <span aria-hidden className="style-space" />
                      <span>
                        {preset.name}
                        {selected && <Check size={14} />}
                      </span>
                    </button>
                    <div className="style-picture" inert aria-hidden>
                      <ProfileCover
                        content={
                          design ? applyStudioDesign(draft, preset) : applyCoverLayout(draft, preset.id)
                        }
                        src={draft.hero ? mediaUrl(owner, draft.hero, undefined, "thumb") : undefined}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {part && choices && field && (
            <div className="style-list layout-list">
              {choices.map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  data-preset={value}
                  aria-pressed={(view[field] ?? choices[0][0]) === value}
                  onClick={() =>
                    change((old) =>
                      updateSection(old, part, (s) => {
                        if (field === "aboutLayout" && value === "auto") {
                          const next = { ...s };
                          delete next.aboutLayout;
                          return next;
                        }
                        return { ...s, [field]: value };
                      }),
                    )
                  }
                >
                  <LayoutSketch name={value} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
          )}
          {part && part !== "hero" && <SlideSurface id={part} content={draft} change={change} />}
          {design && (
            <details
              className="comparison-details"
              onToggle={(e) => {
                if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: "nearest" });
              }}
            >
              <summary>글꼴 · 색상 · 효과</summary>
              <div className="design-options">
                <label className="cp-field">
                  <span>제목 글꼴</span>
                  <select
                    value={draft.typography ?? "default"}
                    onChange={(e) => {
                      const typography = e.target.value as SiteContent["typography"];
                      change((old) => ({ ...old, typography }));
                    }}
                  >
                    <option value="default">디자인 기본</option>
                    <option value="sans">고딕</option>
                    <option value="serif">명조</option>
                  </select>
                </label>
                <h3>강조 색상</h3>
                {draft.hero && (
                  <PhotoColor
                    key={draft.hero.id}
                    ownerId={owner}
                    photo={draft.hero}
                    current={draft.color}
                    apply={(color) => change((old) => ({ ...old, color }))}
                  />
                )}
                <div className="look-swatches">
                  {Object.entries(COLORS).map(([color, swatch]) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={swatch.name}
                      title={swatch.name}
                      style={{ background: swatch.value }}
                      aria-pressed={draft.color === color}
                      onClick={() => change((old) => ({ ...old, color: color as SiteContent["color"] }))}
                    >
                      {draft.color === color && <Check size={15} />}
                    </button>
                  ))}
                </div>
                <label className="cp-check">
                  <input
                    type="checkbox"
                    checked={!!draft.illustrate}
                    onChange={() => change((old) => ({ ...old, illustrate: !old.illustrate }))}
                  />
                  갤러리 사진을 소개와 활동에도 활용
                </label>
                <label className="cp-check">
                  <input
                    type="checkbox"
                    checked={!!draft.subtleMotion}
                    onChange={() => change((old) => ({ ...old, subtleMotion: !old.subtleMotion }))}
                  />
                  스크롤할 때 부드럽게 표시
                </label>
              </div>
            </details>
          )}
        </div>
        <div className="comparison-actions">
          <button
            type="button"
            disabled={!changed}
            onClick={() => {
              showAfter(true);
              setDraft(content);
            }}
          >
            <RotateCcw size={16} />
            원래대로
          </button>
          <button type="button" onClick={close}>
            취소
          </button>
          <button type="button" className="apply-appearance" disabled={!changed} onClick={() => apply(draft)}>
            적용
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
