"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Check, ChevronDown, CircleCheck, Clock3, ListTree, PanelsTopLeft } from "lucide-react";
import { editorSteps, stepTitle, type EditorStep, type GuideState } from "@/lib/editor-guide";
import { editorSections, type SectionId } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";
import { BusinessTemplate } from "./business-template";
import { RestoreSection } from "./section-removal";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type MapProps = {
  content: SiteContent;
  state: GuideState;
  current: EditorStep;
  width: number;
  ownerId: string;
  disabled: boolean;
  canvas: RefObject<HTMLDivElement | null>;
  go: (id: EditorStep) => void;
  restore: (id: SectionId) => void;
  switchMode: () => void;
};

type Area = { id: EditorStep; top: number; height: number };

function progress({ content, state }: MapProps) {
  const steps = editorSteps(content).slice(1);
  return Math.round((100 * steps.filter((id) => state.done.includes(id)).length) / steps.length);
}

function ModeSwitch({ state, disabled, switchMode }: MapProps) {
  return (
    <div className="mode-slider" role="group" aria-label="편집 방식" data-mode={state.mode}>
      {(["guided", "free"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className={mode !== state.mode ? "gs-toggle" : undefined}
          aria-pressed={mode === state.mode}
          disabled={disabled}
          onClick={() => {
            if (state.mode !== mode) switchMode();
          }}
        >
          {mode === "guided" ? "순차편집" : "자유편집"}
        </button>
      ))}
    </div>
  );
}

const rowSize = 46;

// The page remains one continuous image of the live document. Only the
// labels move apart to make room for short, empty or deleted sections.
function labelPositions(rows: EditorStep[], areas: Area[], height: number) {
  let last = -rowSize;
  return rows.map((id, i) => {
    const area = areas.find((a) => a.id === id);
    const ideal = area ? area.top + (area.height - rowSize) / 2 : last + rowSize;
    last = Math.max(last + rowSize, Math.min(ideal, height - (rows.length - i) * rowSize));
    return last;
  });
}

function PageStrip({ content, current, state, ownerId, width, go, restore, disabled, canvas }: MapProps) {
  const live = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const [metric, measure] = useState({ scale: 0.1, height: 1, length: 1, areas: [] as Area[] });
  const rows: EditorStep[] = ["menu", "hero", ...editorSections(content)];
  const minHeight = rows.length * rowSize;
  const [hover, setHover] = useState<EditorStep>();

  useLayoutEffect(() => {
    const raw = live.current;
    const box = viewport.current;
    if (!raw || !box) return;
    const elements = [...raw.querySelectorAll<HTMLElement>(".fo-header, [data-part]")];
    const refresh = () => {
      if (!raw.offsetHeight || !box.clientWidth) return;
      const height = raw.offsetHeight;
      const available = Math.max(1, box.clientWidth * 0.47);
      const fit = Math.max(minHeight, box.clientHeight - 12) / height;
      const scale = Math.min(available / width, Math.max(44 / width, fit));
      raw.style.transform = "scale(" + scale + ")";
      const top = raw.getBoundingClientRect().top;
      const areas = elements
        .filter((el) => el.offsetHeight)
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { id: (el.dataset.part ?? "menu") as EditorStep, top: rect.top - top, height: rect.height };
        });
      measure({ scale, height: height * scale, length: Math.max(height * scale, minHeight), areas });
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(raw);
    observer.observe(box);
    elements.forEach((el) => observer.observe(el));
    refresh();
    return () => observer.disconnect();
  }, [content, width, minHeight]);

  // Track what is actually in view, including a group of sections on a
  // multi-page site. Scrolling must never steal focus from an input.
  useLayoutEffect(() => {
    const root = canvas.current;
    const el = cursor.current;
    if (!root || !el) return;
    const overview = root.querySelector<HTMLElement>(".go-frame:not(.go-map)");
    const frame = overview ?? root;
    const display = () => {
      const bounds = frame.getBoundingClientRect();
      const nodes = [...frame.querySelectorAll<HTMLElement>(".fo-header, [data-part]")];
      const visible: number[] = [];
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (!rect.height || rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
        const target = metric.areas.find((area) => area.id === (node.dataset.part ?? "menu"));
        if (!target) continue;
        if (!node.dataset.part && frame.scrollTop > 1) continue;
        const scale = target.height / rect.height;
        visible.push(
          target.top + Math.max(0, bounds.top - rect.top) * scale,
          target.top + Math.min(rect.height, bounds.bottom - rect.top) * scale,
        );
      }
      el.hidden = !visible.length;
      if (!visible.length) return;
      const start = Math.min(...visible);
      el.style.top = start + "px";
      el.style.height = Math.max(4, Math.max(...visible) - start) + "px";
    };
    const observer = new ResizeObserver(display);
    observer.observe(frame);
    const child = frame.firstElementChild;
    if (child) observer.observe(child);
    frame.addEventListener("scroll", display, { passive: true });
    display();
    return () => {
      observer.disconnect();
      frame.removeEventListener("scroll", display);
    };
  }, [metric, current, canvas]);

  useLayoutEffect(() => {
    const box = viewport.current;
    const active = box?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!box || !active) return;
    const top = active.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top + rowSize > box.clientHeight) box.scrollTop += top - (box.clientHeight - rowSize) / 2;
  }, [current, metric.length]);

  const offset = (metric.length - metric.height) / 2;
  const labels = labelPositions(
    rows,
    metric.areas.map((a) => ({ ...a, top: a.top + offset })),
    metric.length,
  );
  return (
    <div className="strip-viewport" ref={viewport} onPointerLeave={() => setHover(undefined)}>
      <div className="strip-body" style={{ height: metric.length }}>
        <div
          className="strip-paper"
          aria-hidden
          style={{ width: width * metric.scale, height: metric.height, top: offset }}
        >
          <div className="go-clip">
            <div
              ref={live}
              inert
              className="go-sheet"
              style={{ width, transform: "scale(" + metric.scale + ")" }}
            >
              <BusinessTemplate content={content} ownerId={ownerId} preview allPages />
            </div>
          </div>
          {metric.areas.map(({ id, top, height }) => (
            <div
              key={id}
              className="strip-zone"
              data-region={id}
              data-selected={id === current}
              data-hover={id === hover}
              style={{ top, height }}
              onPointerEnter={() => setHover(id)}
              onClick={() => !disabled && go(id)}
            />
          ))}
          <div className="strip-cursor" ref={cursor} />
        </div>
        <nav aria-label="홈페이지 영역" className="strip-labels">
          {rows.map((id, i) => {
            const removed =
              id !== "menu" &&
              id !== "hero" &&
              id !== "review" &&
              id !== "overview" &&
              content.navigation?.hidden.includes(id);
            const title = stepTitle(content, id);
            return (
              <div key={id} style={{ top: labels[i] }} onPointerEnter={() => setHover(id)}>
                {removed ? (
                  <RestoreSection content={content} id={id} disabled={disabled} restore={restore} />
                ) : (
                  <button
                    type="button"
                    data-step={id}
                    aria-current={current === id ? "step" : undefined}
                    data-hover={id === hover}
                    title={title}
                    aria-label={title + " 편집"}
                    disabled={disabled}
                    onClick={() => go(id)}
                  >
                    <span>{title}</span>
                    {state.done.includes(id) ? (
                      <Check size={14} aria-label="완료" />
                    ) : (
                      state.later.includes(id) && <Clock3 size={13} aria-label="나중에" />
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export function StudioMap(props: MapProps) {
  const { current, go, disabled } = props;
  return (
    <div className="studio-map">
      <ModeSwitch {...props} />
      <button
        className="strip-heading"
        type="button"
        data-step="overview"
        aria-current={current === "overview" ? "step" : undefined}
        onClick={() => go("overview")}
        disabled={disabled}
      >
        <PanelsTopLeft size={16} />
        전체 구성
        {props.state.mode === "guided" && <span aria-label="제작 진행률">{progress(props)}%</span>}
      </button>
      <PageStrip {...props} />
      <button
        type="button"
        className="strip-finish"
        data-step="review"
        disabled={disabled}
        aria-current={current === "review" ? "step" : undefined}
        onClick={() => go("review")}
      >
        <CircleCheck size={17} />
        최종 확인
      </button>
    </div>
  );
}

export function MapDrawer(props: MapProps) {
  const [open, show] = useState(false);
  const count = props.content.navigation?.pendingRemoval?.length;
  return (
    <>
      <button
        type="button"
        className="gs-jump"
        onClick={() => show(true)}
        disabled={props.disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span className="sr-only">전체 구성과 편집 방식, 현재</span>
        <ListTree size={18} />
        <b>{stepTitle(props.content, props.current)}</b>
        <span>
          {count ? "복구 " + count : props.state.mode === "guided" ? progress(props) + "%" : "자유편집"}
        </span>
        <ChevronDown size={14} />
      </button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent className="gs-dialog studio-map-dialog">
          <DialogTitle>전체 구성</DialogTitle>
          <DialogDescription className="sr-only">
            원하는 영역을 누르거나 삭제한 영역을 복구하세요.
          </DialogDescription>
          <StudioMap
            {...props}
            go={(id) => {
              show(false);
              props.go(id);
            }}
            restore={(id) => {
              show(false);
              props.restore(id);
            }}
            switchMode={() => {
              show(false);
              props.switchMode();
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
