"use client";

import { useLayoutEffect, useRef } from "react";
import { PencilLine } from "lucide-react";
import { imageStyle } from "@/lib/image-layout";
import { stepTitle } from "@/lib/editor-guide";
import { mediaUrl } from "@/lib/media";
import { sectionsFor, type SitePart } from "@/lib/page-model";
import type { SampleItem } from "@/lib/sample-review";
import type { SiteContent } from "@/lib/schema";
import { shareInfo } from "@/lib/sharing";
import { BusinessTemplate } from "./business-template";
import { hasProfileCover } from "./profile-cover";
import "./sample-location.css";

// A link's destination, a full story and a free object's alt text are
// edited through the link, photo and object that expose them on the page.
function findTarget(sheet: HTMLElement, path: string) {
  if (path.startsWith("objects.")) {
    return sheet.querySelector<HTMLElement>('[data-object="' + CSS.escape(path.split(".")[1]) + '"]');
  }
  const field = path
    .replace(/^(links|actions)\.(\d+)\.url$/, "$1.$2.label")
    .replace(/^(schedule\..+)\.url$/, "$1")
    .replace(/^(projects\.\d+)\.story$/, "$1.image");
  const node = sheet.querySelector<HTMLElement>('[data-path="' + CSS.escape(field) + '"]');
  if (node?.matches("figure,article:not(.event-row)"))
    return node.querySelector<HTMLElement>("blockquote,h3") ?? node;
  if (path === "region" && !node) return sheet.querySelector<HTMLElement>('[data-path="specialty"]');
  return node;
}

function ShareCard({ content, owner }: { content: SiteContent; owner: string }) {
  const { image, title, description } = shareInfo(content);
  return (
    <div className="sample-share">
      {image && (
        <img
          data-path="sharing.image"
          alt=""
          src={mediaUrl(owner, image, undefined, "thumb")}
          style={imageStyle(image)}
        />
      )}
      <div>
        <b data-path="sharing.title">{title}</b>
        <div data-path="sharing.description">{description}</div>
      </div>
    </div>
  );
}

export function SampleLocation({
  content,
  owner,
  row,
  edit,
  disabled,
}: {
  content: SiteContent;
  owner: string;
  row: SampleItem;
  edit: () => void;
  disabled: boolean;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const { path } = row;
  const sharing = path.startsWith("sharing.");
  const sections = sectionsFor(content, false);
  let part: SitePart = row.part;
  if (path === "region" && hasProfileCover(content)) {
    if (sections.includes("contact")) part = "contact";
    else if (sections.includes("about")) part = "about";
  }
  if (path === "name" && content.heroTitle && sections.includes("contact")) part = "contact";
  const title = sharing ? "공유 및 검색" : path === "logo" ? "이름과 메뉴" : stepTitle(content, part);
  useLayoutEffect(() => {
    const parent = holder.current;
    if (!parent) return;
    const viewport = parent.querySelector<HTMLElement>(".sample-window")!;
    const sheet = viewport.querySelector<HTMLElement>(".go-sheet")!;
    const marker = viewport.querySelector<HTMLElement>(".sample-marker")!;
    const target = findTarget(sheet, path);
    // Measure only the chosen slide. No second, full website is mounted for each list row.
    function measure() {
      if (!viewport.clientWidth || !sheet.clientWidth || !sheet.clientHeight) return;
      sheet.style.transform = "none";
      const carousel = target?.closest<HTMLElement>(".fo-works");
      if (carousel && target && carousel.scrollWidth > carousel.clientWidth) {
        const area = carousel.getBoundingClientRect();
        const box = target.getBoundingClientRect();
        carousel.scrollLeft += box.left - area.left + (box.width - area.width) / 2;
      }
      const frame = sheet.getBoundingClientRect();
      const cap = viewport.clientHeight;
      const scale = (viewport.clientWidth - 10) / frame.width;
      const rect = target?.getBoundingClientRect();
      const exact = !!rect && rect.width > 0 && rect.height > 0;
      const center = exact ? (rect.top - frame.top + rect.height / 2) * scale : 0;
      const height = frame.height * scale;
      const top =
        height <= cap - 10 ? (cap - height) / 2 : Math.min(5, Math.max(cap - height - 5, cap / 2 - center));
      sheet.style.transform = "translate(5px," + top + "px) scale(" + scale + ")";
      viewport.dataset.located = exact ? "field" : "slide";
      marker.hidden = !exact;
      if (exact) {
        const left = Math.max(3, 5 + (rect.left - frame.left) * scale - 3);
        const y = Math.max(3, top + (rect.top - frame.top) * scale - 3);
        const right = Math.min(viewport.clientWidth - 3, 5 + (rect.right - frame.left) * scale + 3);
        const bottom = Math.min(cap - 3, top + (rect.bottom - frame.top) * scale + 3);
        Object.assign(marker.style, {
          left: left + "px",
          top: y + "px",
          width: Math.max(8, right - left) + "px",
          height: Math.max(8, bottom - y) + "px",
        });
      }
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(sheet);
    if (target) observer.observe(target);
    measure();
    // Scroll inside the review pane only. Keep the owner's editing position intact.
    const column = parent.closest<HTMLElement>(".gs-review");
    const body =
      column && getComputedStyle(column).overflowY === "auto"
        ? column
        : parent.closest<HTMLElement>(".publication-body");
    if (body) {
      const view = body.getBoundingClientRect();
      const bounds = parent.getBoundingClientRect();
      if (bounds.bottom > view.bottom - 8)
        body.scrollTop += Math.min(bounds.top - view.top - 4, bounds.bottom - view.bottom + 8);
      else if (bounds.top < view.top) body.scrollTop += bounds.top - view.top - 4;
    }
    return () => observer.disconnect();
  }, [path, part, content]);
  return (
    <div
      ref={holder}
      className="sample-location"
      role="region"
      aria-label={title + " · " + row.label + " 위치"}
    >
      <div className="sample-position">
        <span>{title}</span>
        <span>{row.label}</span>
      </div>
      <div className="sample-window" aria-hidden="true" inert>
        <div className="go-sheet" style={{ width: sharing ? 720 : 1024 }}>
          {sharing ? (
            <ShareCard content={content} owner={owner} />
          ) : (
            <BusinessTemplate
              content={content}
              ownerId={owner}
              preview
              outline
              previewPart={part}
              previewPath={path}
            />
          )}
        </div>
        <div className="sample-marker" hidden />
      </div>
      <div className="sample-section-only">해당 슬라이드의 전체 위치를 보여 드려요.</div>
      <button type="button" className="sample-edit" disabled={disabled} onClick={edit}>
        <PencilLine size={15} aria-hidden /> 이 항목 수정하기
      </button>
    </div>
  );
}
