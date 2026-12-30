"use client";
import { useMemo, useState, useLayoutEffect } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import { Button } from "./ui/button";
import { BusinessTemplate } from "./business-template";
import { labelFor, sectionsFor, sectionView, kindFor, onlyVisible, type SitePart } from "@/lib/page-model";
import type { SiteContent, SiteRecord } from "@/lib/schema";
import "./studio-review.css";

// Start on the portion that actually changed. Compare visible section data
// without equating Firestore's arbitrary object key order with an edit.
function changedParts(left: SiteContent, right: SiteContent) {
  const a = onlyVisible(left),
    b = onlyVisible(right);
  const stable = (value: unknown) =>
    JSON.stringify(value, (_, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([l], [r]) => l.localeCompare(r)))
        : v,
    );
  function section(c: SiteContent, id: SitePart) {
    if (id === "hero")
      return [
        c.name,
        c.heroTitle,
        c.subtitle,
        c.heroAlign,
        c.heroShade,
        c.coverArt,
        c.textCover,
        c.navigation?.mode,
        c.tagline,
        c.specialty,
        c.industry,
        c.logo,
        c.hero,
        c.heroPosition,
        c.actions,
        c.highlights,
        c.layout,
        c.color,
        c.typography,
        c.experience,
        c.subtleMotion,
        c.finish?.shade || false,
        c.finish?.longTitle || false,
      ];
    if (!sectionsFor(c, false).includes(id)) return null;
    const v = sectionView(c, id);
    const k = kindFor(c, id);
    const headings = Object.entries(v.headings ?? {}).filter(
      ([key]) => key.startsWith(k) || (k === "contact" && key.startsWith("inquiry")),
    );
    const data =
      k === "contact"
        ? [c.phone, c.email, c.kakao, c.links, c.address, c.region, c.hours, c.businessInfo, c.inquiryEnabled]
        : k === "hero"
          ? null
          : v[k];
    return [
      labelFor(c, id),
      data,
      Object.fromEntries(headings),
      v.surfaces?.[id],
      (c.navigation?.mode === "tabs" ? c.navigation.pageHidden : c.navigation?.menuHidden)?.includes(id) ??
        false,
      c.navigation?.mode === "tabs" ? c.navigation.groups?.[id] : undefined,
      k === "projects"
        ? [v.gallery, v.featureGallery, v.featureGalleryStyle, v.featureGalleryCount]
        : k === "services"
          ? v.serviceLayout
          : k === "about"
            ? v.aboutLayout
            : k === "reviews"
              ? v.reviewLayout
              : null,
      k === "about" || k === "career" || k === "schedule" ? v.sectionPhotos?.[k] : null,
    ];
  }
  const old = sectionsFor(a, false),
    current = sectionsFor(b, false);
  const ids = new Set<SitePart>(["hero", ...current, ...old]);
  const changed = Array.from(ids).filter(
    (id) =>
      stable(section(a, id)) !== stable(section(b, id)) ||
      (id !== "hero" && old.indexOf(id) !== current.indexOf(id)),
  );
  if (!changed.length && a.finish?.spacing !== b.finish?.spacing && current[0]) changed.push(current[0]);
  return changed;
}

// When a tall mobile picture pushes the changed text below the fold,
// reveal the wording itself in both columns. The top remains reachable.
function scrollToPart(frame: HTMLDivElement | null, part?: SitePart, field?: string) {
  if (!frame || !part) return;
  for (const viewport of frame.querySelectorAll<HTMLElement>(".review-site")) {
    const target = viewport.querySelector<HTMLElement>('[data-part="' + part + '"]');
    const bar = viewport.querySelector(".fo-header")?.clientHeight ?? 0;
    if (part !== "hero" && target) {
      viewport.scrollTop += target.getBoundingClientRect().top - viewport.getBoundingClientRect().top - bar;
      continue;
    }
    viewport.scrollTop = 0;
    if (!field || !target) continue;
    const text = target.querySelector<HTMLElement>(field);
    if (!text) continue;
    const box = text.getBoundingClientRect();
    const bounds = viewport.getBoundingClientRect();
    if (box.bottom > bounds.bottom - 12) {
      const gap = Math.max(12, (viewport.clientHeight - bar - box.height) / 2);
      viewport.scrollTop = Math.max(0, box.top - bounds.top - bar - gap);
    }
  }
}

export function StudioReview({
  site,
  content,
  close,
}: {
  site: SiteRecord;
  content: SiteContent;
  close: () => void;
}) {
  const [showBefore, setShowBefore] = useState(false);
  const [panes, attach] = useState<HTMLDivElement | null>(null);
  const [wide, expand] = useState(false);
  const before = site.published ?? content;
  const after = content;
  const parts = useMemo(() => changedParts(before, after), [before, after]);
  const coverField =
    before.name !== after.name || !!before.finish?.longTitle !== !!after.finish?.longTitle
      ? ".pc-name"
      : before.tagline !== after.tagline
        ? ".pc-tagline"
        : before.specialty !== after.specialty
          ? ".pc-role"
          : undefined;
  useLayoutEffect(() => {
    if (!panes) return;
    const frame = requestAnimationFrame(() => scrollToPart(panes, parts[0], coverField));
    return () => cancelAnimationFrame(frame);
  }, [panes, parts, wide, coverField]);
  function switchView(left: boolean) {
    if (showBefore === left || !panes) return;
    const frames = panes.querySelectorAll<HTMLElement>(".review-site");
    const from = frames[showBefore ? 0 : 1],
      to = frames[showBefore ? 1 : 0];
    const top = from.getBoundingClientRect().top;
    const line = top + (from.querySelector(".fo-header")?.clientHeight ?? 0) + 16;
    const here = Array.from(from.querySelectorAll<HTMLElement>("[data-part]"))
      .filter((e) => e.getBoundingClientRect().top <= line)
      .at(-1);
    const other = here && to.querySelector<HTMLElement>('[data-part="' + here.dataset.part + '"]');
    if (here && other)
      to.scrollTop +=
        other.getBoundingClientRect().top -
        to.getBoundingClientRect().top -
        (here.getBoundingClientRect().top - top);
    else to.scrollTop = from.scrollTop;
    setShowBefore(left);
  }
  const first = "현재 공개본";
  const second = "수정 중인 초안";
  const title = "공개본과 비교";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="studio-review" data-wide={wide || undefined}>
        <header>
          <div className="review-title">
            <DialogTitle>{title}</DialogTitle>
            <button
              type="button"
              className="review-size"
              aria-pressed={wide}
              onClick={() => expand((v) => !v)}
            >
              {wide ? "나란히 보기" : "넓게 비교"}
            </button>
          </div>
          <DialogDescription>
            방문자에게는 공개본만 보여요. 업데이트를 누를 때까지 초안은 나에게만 보여요.
          </DialogDescription>
        </header>
        {parts.length > 0 && (
          <div className="review-jumps">
            <span>변경 위치</span>
            {parts.map((part) => (
              <button key={part} onClick={() => scrollToPart(panes, part, coverField)}>
                {labelFor(sectionsFor(after, false).some((id) => id === part) ? after : before, part)}
              </button>
            ))}
          </div>
        )}
        <div className="review-switch">
          <button aria-pressed={showBefore} onClick={() => switchView(true)}>
            {first}
          </button>
          <button aria-pressed={!showBefore} onClick={() => switchView(false)}>
            {second}
          </button>
        </div>
        <div className="review-panes" ref={attach} data-side={showBefore ? "before" : "after"}>
          {([before, after] as const).map((value, i) => (
            <section className="review-column" key={i} aria-label={i ? second : first}>
              <h3>{i ? second : first}</h3>
              <div className="preview-page review-site">
                <BusinessTemplate content={value} ownerId={site.ownerId} preview />
              </div>
            </section>
          ))}
        </div>
        <footer>
          <Button variant="outline" onClick={close}>
            공개 설정으로 돌아가기
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
