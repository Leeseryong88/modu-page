"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Maximize2, Minus, Plus, PanelsLeftBottom } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import type { SitePart } from "@/lib/page-model";
import { stepTitle, type EditorStep } from "@/lib/editor-guide";
import { BusinessTemplate } from "./business-template";

type Area = { id: SitePart | "menu"; top: number; height: number };
type Props = {
  showMap?: boolean;
  content: SiteContent;
  ownerId: string;
  width: number;
  go: (step: EditorStep) => void;
};

function placeLabels(areas: Area[], height: number) {
  const last = areas.length - 1;
  const gap = Math.min(44, Math.max(0, (height - 28) / Math.max(1, last)));
  let previous = 14 - gap;
  return areas.map(({ top, height: size }, i) => {
    const y = Math.max(previous + gap, Math.min(top + size / 2, height - 14 - (last - i) * gap));
    previous = y;
    return gap >= 22 ? y : undefined;
  });
}

// Both scales use the live visitor renderer. Re-measure the actual sections
// when a font, image, device or text edit changes the page height.
function LiveSheet({
  content,
  ownerId,
  width,
  go,
  zoom,
  scroller,
  miniature,
}: Props & {
  zoom: number;
  scroller: RefObject<HTMLDivElement | null>;
  miniature?: boolean;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const [metric, measure] = useState({ scale: 0.1, height: 1, areas: [] as Area[], labels: false });
  const frame = miniature ? map : scroller;
  useLayoutEffect(() => {
    const raw = sheet.current;
    const box = frame.current;
    const scroll = scroller.current;
    if (!raw || !box || !scroll) return;
    const position = () => {
      const region = cursor.current;
      if (!region || !scroll.scrollHeight) return;
      region.style.top = (100 * scroll.scrollTop) / scroll.scrollHeight + "%";
      region.style.height = (100 * scroll.clientHeight) / scroll.scrollHeight + "%";
    };
    const refresh = () => {
      const labels = !zoom && box.clientWidth >= 185;
      const available = Math.max(1, box.clientWidth - (labels ? Math.min(160, box.clientWidth * 0.53) : 4));
      const height = Math.max(1, raw.offsetHeight);
      const fit = Math.min(available / width, Math.max(1, box.clientHeight - 14) / height);
      const scale = zoom ? Math.max(fit, Math.min(1, available / width) * zoom) : fit;
      raw.style.transform = "scale(" + scale + ")";
      const top = raw.getBoundingClientRect().top;
      const areas = [...raw.querySelectorAll<HTMLElement>(".fo-header, [data-part]")]
        .filter((el) => el.offsetHeight)
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { id: (el.dataset.part ?? "menu") as Area["id"], top: rect.top - top, height: rect.height };
        });
      measure({ scale, areas, height: Math.ceil(height * scale), labels });
      position();
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(raw);
    observer.observe(box);
    const board = scroll.firstElementChild;
    if (miniature && board) observer.observe(board);
    scroll.addEventListener("scroll", position);
    refresh();
    return () => {
      observer.disconnect();
      scroll.removeEventListener("scroll", position);
    };
  }, [content, width, zoom, frame, miniature, scroller]);
  const lines = placeLabels(metric.areas, metric.height);
  // Grow a small menu target into the space ABOVE the page. Extending it
  // down made the start of the cover open the menu on scaled layouts.
  const header = metric.areas.find((area) => area.id === "menu");
  const headroom = !miniature && !metric.labels && header ? Math.max(0, 40 - header.height) : 0;
  return (
    <div ref={frame} className={miniature ? "go-frame go-map" : "go-frame"} aria-hidden={miniature}>
      <div
        className="go-board"
        data-labels={metric.labels}
        style={{ width: width * metric.scale, height: metric.height, marginTop: headroom }}
      >
        <div className="go-clip">
          <div
            ref={sheet}
            inert
            className="go-sheet"
            style={{ width, transform: "scale(" + metric.scale + ")" }}
          >
            <BusinessTemplate content={content} ownerId={ownerId} preview allPages />
          </div>
        </div>
        {metric.areas.map(({ id, top, height }, i) => {
          const y = lines[i];
          const extra = id === "menu" ? headroom : 0;
          const title = stepTitle(content, id);
          return (
            <button
              type="button"
              key={id}
              data-region={id}
              aria-label={title + " 편집"}
              title={title + " 편집"}
              tabIndex={miniature ? -1 : 0}
              style={{ top: top - extra, height: height + extra }}
              onClick={() => go(id)}
            >
              {metric.labels && y !== undefined && (
                <span style={{ top: y - top }}>
                  <svg width="16" height="2" aria-hidden>
                    <path
                      d={"M0 " + (top + height / 2 - y + 1) + " L12 1 H16"}
                      fill="none"
                      stroke="currentColor"
                    />
                  </svg>
                  <b>{title}</b>
                </span>
              )}
            </button>
          );
        })}
        {miniature && <div className="go-cursor" ref={cursor} />}
      </div>
    </div>
  );
}

export function GuideOverview(props: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  return (
    <div className="go-view">
      <div className="go-pair">
        <LiveSheet {...props} scroller={scroller} zoom={zoom} />
        {props.showMap && zoom > 0 && <LiveSheet {...props} scroller={scroller} zoom={0} miniature />}
      </div>
      <div className="go-zoom" role="group" aria-label="전체 보기 배율">
        <button aria-label="축소" disabled={!zoom} onClick={() => setZoom((n) => (n <= 0.5 ? 0 : n - 0.25))}>
          <Minus size={16} />
        </button>
        <button onClick={() => setZoom(zoom === 0 ? 1 : 0)}>
          {zoom ? (
            <>
              <Maximize2 size={14} />
              한눈에 보기
            </>
          ) : (
            <>
              <PanelsLeftBottom size={14} />
              크게 보기
            </>
          )}
        </button>
        <button
          aria-label="확대"
          disabled={zoom >= 2}
          onClick={() => setZoom((n) => (n === 0 ? 0.5 : n + 0.25))}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}
