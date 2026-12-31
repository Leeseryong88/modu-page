"use client";

import { memo, useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import {
  Check,
  ChevronDown,
  CircleCheck,
  CirclePlus,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  LayoutTemplate,
  ListTree,
  MousePointerClick,
  Paintbrush,
  PanelsTopLeft,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { stepTitle } from "@/lib/editor-guide";
import { slideTools, slideTypeName, slideTypes, type Slide, type SlideLabel } from "@/lib/editor-slides";
import { useStartKeyboard } from "@/hooks/use-start-keyboard";
import { useSlideDrag } from "@/hooks/use-slide-drag";
import { editorSections, labelFor, type SectionId, type SitePart } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";
import { BusinessTemplate } from "./business-template";
import { RestoreSection } from "./section-removal";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

type MapProps = {
  content: SiteContent;
  current: Slide;
  width: number;
  ownerId: string;
  disabled: boolean;
  go: (id: Slide) => void;
  manageRemoved: (id: SectionId) => void;
  insert: (after: SitePart) => void;
  preview: () => void;
  design: () => void;
  layout: (part: SitePart) => void;
  rename?: SlideLabel;
  editLabel: (id?: SlideLabel) => void;
  finishRename?: () => void;
  name: (id: SlideLabel, value: string) => void;
  hide: (id: SectionId) => void;
  duplicate: (id: SectionId) => void;
  remove: (id: SectionId) => void;
  move: (id: SectionId, target: SectionId) => void;
};

type Region = SlideLabel;
type Area = { id: Region; top: number; height: number };
type StripProps = MapProps & { adding: boolean; inlineAdd: boolean };

const labelHeight = 52;
const actionHeight = 52;
// Reuse the live page while the pointer moves between labels and drop zones.
const StripTemplate = memo(BusinessTemplate);

// A very short header and two adjacent short sections can be only a few
// pixels apart in the miniature. Space the labels, never distort the page.
function labelPositions(rows: Region[], areas: Area[], height: number, spacing: number) {
  let last = -spacing;
  return rows.map((id, i) => {
    const area = areas.find((a) => a.id === id);
    const ideal = area ? area.top + (area.height - labelHeight) / 2 : last + spacing;
    last = Math.max(last + spacing, Math.min(ideal, height - (rows.length - i) * spacing));
    return last;
  });
}

function PageStrip(props: StripProps) {
  const {
    content,
    current,
    ownerId,
    width,
    go,
    manageRemoved,
    disabled,
    adding,
    inlineAdd,
    insert,
    layout,
    editLabel,
    rename,
    move,
  } = props;
  const insertHelp = useId();
  const typePrefix = useId();
  const returnTo = useRef<SlideLabel | undefined>(undefined);
  const live = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [metric, measure] = useState({ scale: 0.1, height: 1, length: 1, width: 1, areas: [] as Area[] });
  const rows: Region[] = ["menu", "hero", ...editorSections(content)];
  const minHeight = rows.length * labelHeight;
  const [hover, setHover] = useState<Region>();
  const [gap, setGap] = useState<SitePart>();

  useLayoutEffect(() => {
    const raw = live.current;
    const box = viewport.current;
    if (!raw || !box) return;
    const elements = [...raw.querySelectorAll<HTMLElement>(".fo-header, [data-part]")];
    const refresh = () => {
      if (!raw.offsetHeight || !box.clientWidth) return;
      const height = raw.offsetHeight;
      const available = Math.max(1, box.clientWidth * 0.36);
      const padding = getComputedStyle(box);
      const inset = parseFloat(padding.paddingTop) + parseFloat(padding.paddingBottom);
      const fit = Math.max(minHeight, box.clientHeight - inset) / height;
      const scale = Math.min(available / width, Math.max((width < 640 ? 26 : 42) / width, fit));
      raw.style.transform = "scale(" + scale + ")";
      const top = raw.getBoundingClientRect().top;
      const areas = elements
        .filter((el) => el.offsetHeight)
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { id: (el.dataset.part ?? "menu") as Region, top: rect.top - top, height: rect.height };
        });
      measure({
        scale,
        height: height * scale,
        length: Math.max(height * scale, minHeight),
        width: box.clientWidth,
        areas,
      });
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(raw);
    observer.observe(box);
    elements.forEach((el) => observer.observe(el));
    refresh();
    return () => observer.disconnect();
  }, [content, width, minHeight]);

  useLayoutEffect(() => {
    const box = viewport.current;
    if (box) revealLabel(box, '.strip-labels [aria-current="page"]');
  }, [current, metric.length]);

  useLayoutEffect(() => {
    const box = viewport.current;
    if (!box || adding) return;
    if (returnTo.current && !rename) {
      box.querySelector<HTMLElement>('[data-rename="' + returnTo.current + '"]')?.focus({ preventScroll: true });
      returnTo.current = undefined;
    }
    revealLabel(box, rename ? ".strip-editor" : ".strip-labels :focus");
  }, [metric, rename, adding]);

  const offset = (metric.length - metric.height) / 2;
  const areas = metric.areas.map((a) => ({ ...a, top: a.top + offset }));
  const labels = labelPositions(rows, areas, metric.length, labelHeight);
  // Only push the following labels down where needed. The miniature and
  // the selected name stay anchored while the inline actions are open.
  const expanded = rename && rename !== "menu" && rename !== "hero" ? rows.indexOf(rename) : -1;
  if (expanded >= 0) {
    let bottom = labels[expanded] + labelHeight + actionHeight;
    for (let i = expanded + 1; i < rows.length; i++) {
      labels[i] = Math.max(labels[i], bottom);
      bottom = labels[i] + labelHeight;
    }
  }
  const length = Math.max(metric.length, labels.at(-1)! + labelHeight + (expanded === rows.length - 1 ? actionHeight : 0));
  const paperRight = metric.width * 0.19 + (width * metric.scale) / 2;
  const labelLeft = Math.min(metric.width * 0.47, Math.max(metric.width * 0.405, metric.width - 162));
  // The right edge of each real thumbnail and its label share a connector,
  // including when the ordering or wrapped text changes the measured height.
  const connectors = areas.flatMap((area) => {
    const i = rows.indexOf(area.id);
    return i < 0 ? [] : [{ ...area, label: labels[i] + labelHeight / 2 }];
  });
  const gaps = connectors
    .filter((a): a is typeof a & { id: SitePart } => a.id !== "menu")
    .map((area) => {
      const bottom = area.top + area.height;
      const next = labels[rows.indexOf(area.id) + 1] ?? length;
      // Cross the thumbnail at the true edge, then pass between the two
      // names. Neither the miniature nor the list grows in insertion mode.
      const line = Math.min(next, Math.max(area.label + labelHeight / 2, bottom));
      return { ...area, bottom, line };
    });
  const draggable = gaps.flatMap((a) => (a.id === "hero" ? [] : [{ ...a, id: a.id }]));
  const { begin, marker, events } = useSlideDrag(viewport, draggable, move, disabled || adding);
  function nudge(id: SectionId, e: React.KeyboardEvent) {
    if (disabled || adding || !e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const i = draggable.findIndex((row) => row.id === id);
    const next = draggable[i + (e.key === "ArrowUp" ? -1 : 1)];
    if (next) move(id, next.id);
  }
  const activeGap =
    adding && (gaps.find((a) => a.id === (gap ?? current)) ?? (current === "review" ? gaps.at(-1) : gaps[0]));
  function nearest(event: MouseEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - box.top;
    const x = event.clientX - box.left;
    if (x > paperRight) {
      const label = (event.target as Element).closest<HTMLElement>("[data-label]")?.dataset.label;
      if (label === "menu") return;
      const row = gaps.find((a) => a.id === label);
      if (label && !row) return;
      if (row && y > row.label - labelHeight / 2 + 4) return row.id;
    }
    const distance = (a: (typeof gaps)[number]) => Math.abs((x <= paperRight ? a.bottom : a.line) - y);
    let best = gaps[0];
    for (const region of gaps) if (distance(region) < distance(best)) best = region;
    return best?.id;
  }
  function chooseGap(id: SitePart) {
    if (!disabled && adding) {
      setGap(undefined);
      insert(id);
    }
  }
  function keyPosition(e: React.KeyboardEvent<HTMLElement>) {
    if (!adding || !["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const options = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-after]")];
    const index = options.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? options.length - 1 : index + (e.key === "ArrowUp" ? -1 : 1);
    options[next]?.focus();
  }
  return (
    <div
      className="strip-viewport"
      ref={viewport}
      {...events}
      data-moving={marker?.id}
      onPointerLeave={() => {
        setHover(undefined);
        setGap(undefined);
      }}
    >
      <div
        className="strip-body"
        style={{ height: length }}
        onPointerMove={adding ? (e) => setGap(nearest(e)) : undefined}
        onClick={
          adding
            ? (e) => {
                const id = nearest(e);
                if (id) chooseGap(id);
              }
            : undefined
        }
      >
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
              <StripTemplate content={content} ownerId={ownerId} preview allPages outline />
            </div>
          </div>
          {metric.areas.map(({ id, top, height }) => (
            <div
              key={id}
              className="strip-zone"
              data-region={id}
              data-selected={!adding && id === current}
              data-hover={!adding && id === hover}
              style={{ top, height }}
              onPointerDown={(e) => {
                if (id !== "hero" && id !== "menu") begin(e, id, true);
              }}
              onPointerEnter={() => setHover(id)}
              onClick={() => !adding && !disabled && go(id)}
            />
          ))}
        </div>
        <svg className="strip-lines" aria-hidden="true" width="100%" height="100%">
          {connectors.map(({ id, top, height, label }) => {
            const y = top + height / 2;
            return (
              <g key={id} data-link={id} data-active={!adding && (id === current || id === hover)}>
                <path d={`M${paperRight} ${y} H${paperRight + 4} L${labelLeft - 4} ${label} H${labelLeft}`} />
                <circle cx={paperRight} cy={y} r={1.8} />
              </g>
            );
          })}
          {marker && marker.target !== marker.id && (
            <path
              className="strip-insertion"
              d={`M0 ${marker.edge} H${paperRight + 4} L${labelLeft} ${marker.label} H${metric.width}`}
            />
          )}
          {activeGap && (
            <path
              className="strip-insertion"
              d={`M0 ${activeGap.bottom} H${paperRight} L${labelLeft} ${activeGap.line} H${metric.width}`}
            />
          )}
        </svg>
        {inlineAdd && !disabled && !rename && !marker && gaps.map(({ id, bottom, line }) => {
          // Follow the real slide edge, then bend towards the space between its labels.
          // The transparent stroke makes the same path clickable without moving any rows.
          const path = `M${-labelLeft} ${bottom - line} H${paperRight - labelLeft} L0 0 H${metric.width - labelLeft}`;
          return (
            <button
              key={id}
              type="button"
              className="strip-boundary"
              data-after={id}
              aria-label={stepTitle(content, id) + " 다음에 슬라이드 추가"}
              aria-haspopup="dialog"
              style={{ left: labelLeft, top: line }}
              onPointerEnter={() => setHover(undefined)}
              onClick={() => insert(id)}
            >
              <svg className="strip-edge" width="1" height="1" aria-hidden="true">
                <path d={path} className="strip-hit" />
                <path d={path} className="strip-insertion" />
              </svg>
              <span className="strip-pin" data-target={id}>
                <Plus size={16} strokeWidth={2.6} aria-hidden />
              </span>
            </button>
          );
        })}
        {activeGap && (
          <button
            type="button"
            aria-label={stepTitle(content, activeGap.id) + " 다음에 추가"}
            className="strip-pin"
            disabled={disabled}
            data-target={activeGap.id}
            style={{ top: Math.min(metric.length - 13, activeGap.line) }}
            onPointerMove={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              chooseGap(activeGap.id);
            }}
          >
            <Plus size={16} strokeWidth={2.6} />
          </button>
        )}
        {adding && (
          <span hidden id={insertHelp}>
            이 슬라이드 다음에 추가
          </span>
        )}
        <nav
          aria-label={adding ? "새 슬라이드를 넣을 위치" : "홈페이지 슬라이드"}
          className="strip-labels"
          style={{ left: labelLeft }}
          onKeyDown={keyPosition}
        >
          {rows.map((id, i) => {
            const fixed = id === "hero" || id === "menu";
            const title = stepTitle(content, id);
            const typeId = typePrefix + "-" + id;
            const badge = (
              <small className="strip-format" id={typeId} aria-hidden="true">
                {slideTypeName(content, id)}
              </small>
            );
            const nameAction =
              id === "menu" ? "홈페이지 이름 변경" : id === "hero" ? "표지 제목 변경" : undefined;
            return (
              <div
                key={id}
                style={{ top: labels[i], height: labelHeight + (i === expanded ? actionHeight : 0) }}
                onPointerEnter={() => setHover(id)}
                data-label={id}
                data-dragging={marker?.id === id || undefined}
                data-active={rename === id || current === id || hover === id}
                onKeyDown={(e) => {
                  if (!fixed) nudge(id, e);
                }}
              >
                {!fixed && content.navigation?.hidden.includes(id) ? (
                  <RestoreSection
                    content={content}
                    id={id}
                    badge={badge}
                    disabled={disabled || adding}
                    manage={manageRemoved}
                  />
                ) : rename === id ? (
                  <LabelPanel
                    id={id}
                    badge={badge}
                    props={props}
                    done={() => {
                      returnTo.current = id;
                      (props.finishRename ?? editLabel)();
                    }}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      data-step={id}
                      data-after={adding && id !== "menu" ? id : undefined}
                      aria-describedby={adding && id !== "menu" ? typeId + " " + insertHelp : typeId}
                      aria-current={current === id ? "page" : undefined}
                      data-hover={!adding && id === hover}
                      title={title}
                      disabled={disabled || (adding && id === "menu")}
                      onFocus={() => {
                        if (adding && id !== "menu") setGap(id);
                      }}
                      onPointerDown={(e) => {
                        if (!fixed) begin(e, id);
                      }}
                      onClick={(e) => {
                        if (!adding) go(id);
                        else if (id !== "menu" && !e.detail) {
                          e.stopPropagation();
                          chooseGap(id);
                        }
                      }}
                    >
                      {badge}
                      <span>{id === "hero" ? content.heroTitle || content.name || "대표 화면" : title}</span>
                      {!fixed && content.navigation?.menuHidden?.includes(id) && (
                        <small className="strip-excluded">메뉴 제외</small>
                      )}
                    </button>
                    <button
                      className={fixed ? "strip-title" : "strip-grip"}
                      type="button"
                      data-rename={id}
                      disabled={disabled || adding}
                      aria-hidden={adding || undefined}
                      title={nameAction ?? "눌러서 이름과 설정 변경 · 끌어서 순서 변경"}
                      aria-label={nameAction ?? title + " 이름 및 순서 변경"}
                      aria-keyshortcuts={fixed ? undefined : "Alt+ArrowUp Alt+ArrowDown"}
                      onPointerDown={(e) => {
                        if (!fixed) begin(e, id);
                      }}
                      onClick={() => editLabel(id)}
                    >
                      <Pencil size={15} aria-hidden />
                    </button>
                    {id !== "menu" && slideTools(content, id).layout && (
                      <button
                        type="button"
                        className="strip-layout"
                        data-layout-for={id}
                        disabled={disabled || adding}
                        aria-hidden={adding || undefined}
                        aria-haspopup="dialog"
                        aria-label={title + " 배치 변경"}
                        title={title + " 배치 변경"}
                        onClick={() => layout(id)}
                      >
                        <LayoutTemplate size={16} />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

function revealLabel(box: HTMLElement, selector: string) {
  const row = box.querySelector(selector)?.closest("[data-label]");
  if (!row) return;
  const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
  const height = row.getBoundingClientRect().height;
  if (top < 0) box.scrollTop += top;
  else if (top + height > box.clientHeight) box.scrollTop += top + height - box.clientHeight;
}

function LabelPanel({
  id,
  props,
  badge,
  done,
}: {
  id: SlideLabel;
  props: MapProps;
  badge: React.ReactNode;
  done: () => void;
}) {
  const { content, editLabel, disabled } = props;
  const section = id !== "hero" && id !== "menu" ? id : null;
  const hidden = section && content.navigation?.menuHidden?.includes(section);
  const field = useRef<HTMLInputElement>(null);
  const [typed, markTyped] = useState(false);
  const fallback = section ? labelFor(content, section) : id === "hero" ? content.name : "";
  const value =
    id === "hero" ? content.heroTitle : id === "menu" ? content.name : content.navigation?.names[id];
  const title = id === "hero" ? "표지 제목" : id === "menu" ? "홈페이지 이름" : "슬라이드 · 메뉴 이름";
  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);
  return (
    <fieldset className="strip-editor" disabled={disabled} aria-label={title + " 편집"}>
      {badge}
      <div className="strip-name">
        <input
          ref={field}
          aria-label={title}
          data-menu-input={id}
          data-field={"menu." + id}
          value={value || (typed ? "" : fallback)}
          maxLength={id === "menu" ? 30 : id === "hero" ? 60 : 12}
          placeholder={fallback || "이름 입력"}
          onChange={(e) => {
            markTyped(true);
            props.name(id, e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              done();
            }
          }}
        />
        <button type="button" className="strip-done" aria-label="이름 변경 완료" title="완료" onClick={done}>
          <Check size={16} />
        </button>
      </div>
      {section && (
        <div className="strip-arrange">
          <button
            type="button"
            title={hidden ? "메뉴에 표시" : "메뉴에서 제외"}
            onClick={() => props.hide(section)}
            className="strip-visibility"
          >
            {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
            {hidden ? "메뉴 표시" : "메뉴 제외"}
          </button>
          {slideTools(content, section).duplicate && (
            <button
              type="button"
              onClick={() => {
                editLabel();
                props.duplicate(section);
              }}
            >
              <Copy size={15} />
              복제
            </button>
          )}
          <button
            type="button"
            className="strip-remove"
            title="해당 영역 삭제하기"
            onClick={() => {
              editLabel();
              props.remove(section);
            }}
          >
            <Trash2 size={15} />
            삭제
          </button>
        </div>
      )}
    </fieldset>
  );
}

export function StudioMap({ drawer = false, ...props }: MapProps & { drawer?: boolean }) {
  const [adding, setAdding] = useState(false);
  const full = !slideTypes(props.content).length;
  const editing = props.rename;
  const inserting = adding && !editing;
  return (
    <div
      className="studio-map"
      data-inserting={inserting || undefined}
      onKeyDown={(e) => {
        if ((inserting || editing) && e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          setAdding(false);
          props.editLabel();
        }
      }}
    >
      {inserting ? (
        <div className="strip-hint" role="status">
          <MousePointerClick size={18} aria-hidden /> 넣을 위치를 눌러 주세요.
        </div>
      ) : (
        <div className="strip-header">
          <button type="button" className="strip-heading" onClick={props.preview} disabled={props.disabled}>
            <PanelsTopLeft size={16} />
            전체 미리보기
          </button>
          <button type="button" className="strip-design" onClick={props.design} disabled={props.disabled}>
            <Paintbrush size={16} />
            디자인
          </button>
        </div>
      )}
      <PageStrip
        {...props}
        adding={inserting}
        inlineAdd={!drawer && !full}
        insert={(part) => {
          setAdding(false);
          props.insert(part);
        }}
      />
      {drawer && (
        <button
          type="button"
          className="strip-add"
          aria-pressed={inserting}
          disabled={props.disabled || full}
          onClick={(e) => {
            props.editLabel();
            setAdding(!inserting);
            if (inserting || e.detail) return;
            const menu = e.currentTarget.closest(".studio-map");
            requestAnimationFrame(() => {
              const choices = menu?.querySelectorAll<HTMLElement>("[data-after]");
              if (!choices?.length) return;
              const active = [...choices].find((el) => el.dataset.after === props.current);
              (active ?? choices[props.current === "review" ? choices.length - 1 : 0]).focus();
            });
          }}
        >
          {inserting ? (
            <>
              <X size={18} />
              추가 취소
            </>
          ) : (
            <>
              <CirclePlus size={20} />
              {full ? "슬라이드 추가 한도" : "슬라이드 추가"}
            </>
          )}
        </button>
      )}
      <button
        type="button"
        className="strip-finish"
        data-step="review"
        disabled={props.disabled}
        aria-current={props.current === "review" ? "page" : undefined}
        onClick={() => {
          setAdding(false);
          props.go("review");
        }}
      >
        <CircleCheck size={17} />
        최종 확인
      </button>
    </div>
  );
}

export function MapDrawer(props: MapProps) {
  const [manual, show] = useState(false);
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
  useStartKeyboard(dialog);
  const open = manual || !!props.rename;
  const close = () => {
    show(false);
    props.editLabel();
  };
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
        aria-label={
          "전체 슬라이드 · " + stepTitle(props.content, props.current) + (count ? " 복구 " + count : "")
        }
      >
        <ListTree size={18} />
        <strong>슬라이드</strong>
        <b>{stepTitle(props.content, props.current)}</b>
        {count ? <span>복구 {count}</span> : null}
        <ChevronDown size={14} />
      </button>
      <Dialog open={open} onOpenChange={(next) => (next ? show(true) : close())}>
        <DialogContent
          ref={setDialog}
          className="gs-dialog studio-map-dialog"
          onEscapeKeyDown={(e) => {
            if (props.rename) e.preventDefault();
          }}
          onOpenAutoFocus={(e) => {
            if (props.rename) e.preventDefault();
          }}
        >
          <DialogTitle>전체 슬라이드</DialogTitle>
          <DialogDescription className="sr-only">
            사진이나 이름을 눌러 편집하거나 새 슬라이드를 추가하세요.
          </DialogDescription>
          <StudioMap
            drawer
            {...props}
            // A rename started on the canvas should return there when done.
            // Keep an explicitly opened slide drawer open for further edits.
            finishRename={() => props.editLabel()}
            editLabel={(id) => {
              show(true);
              props.editLabel(id);
            }}
            go={(id) => {
              close();
              props.go(id);
            }}
            design={() => {
              close();
              props.design();
            }}
            layout={(id) => {
              close();
              props.layout(id);
            }}
            duplicate={(id) => {
              close();
              props.duplicate(id);
            }}
            preview={() => {
              close();
              props.preview();
            }}
            insert={(id) => {
              close();
              props.insert(id);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
