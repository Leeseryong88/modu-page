"use client";
import { useLayoutEffect, useRef, useState, type DragEvent } from "react";
import { ArrowUp, ArrowDown, GripVertical } from "lucide-react";
import { labelFor, sectionOrder, sectionsFor, type SitePart, type SectionId } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";
import { BusinessTemplate } from "./business-template";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./page-map.css";

const WIDTH = 1040;
const DRAG = "application/x-modu-section";
type Area = { id: SitePart; top: number; height: number };
export function PageMap({
  content,
  ownerId,
  current,
  close,
  jump,
  move,
}: {
  content: SiteContent;
  ownerId: string;
  current: SitePart;
  close: () => void;
  jump: (part: SitePart) => void;
  move: (part: SectionId, to: number) => void;
}) {
  // The dialog portal mounts on its own render. Wait for its actual frame,
  // including when the editor's dynamic chunk has just been downloaded.
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<SitePart>();
  const [fit, setFit] = useState(true);
  const [metric, setMetric] = useState({ scale: 0.18, height: 300, areas: [] as Area[] });
  const [selected, setSelected] = useState(current);
  const visible = sectionsFor(content, false);
  const order = sectionOrder(content);
  const tabs = content.navigation?.mode === "tabs";
  useLayoutEffect(() => {
    const raw = sheet.current;
    if (!frame || !raw) return;
    function measure() {
      if (!raw || !frame) return;
      const scale = fit
        ? Math.min(frame.clientWidth / WIDTH, frame.clientHeight / Math.max(1, raw.scrollHeight))
        : frame.clientWidth / WIDTH;
      if (!scale) return;
      raw.style.transform = "scale(" + scale + ")";
      const top = raw.getBoundingClientRect().top;
      const areas = Array.from(raw.querySelectorAll<HTMLElement>("[data-part]"))
        .filter((el) => el.offsetHeight)
        .map((el) => {
          const box = el.getBoundingClientRect();
          return { id: el.dataset.part as SitePart, top: box.top - top, height: box.height };
        });
      setMetric({ scale, height: Math.ceil(raw.scrollHeight * scale), areas });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(raw);
    observer.observe(frame);
    measure();
    return () => observer.disconnect();
  }, [content, selected, frame, fit]);
  function select(id: SitePart) {
    close();
    requestAnimationFrame(() => jump(id));
  }
  function change(id: SectionId, target: SectionId) {
    if (id === target) return;
    move(id, order.indexOf(target));
    setSelected(id);
  }
  function dnd(id: SitePart) {
    return {
      draggable: id !== "hero",
      onDragStart: (e: DragEvent) => {
        e.dataTransfer.setData(DRAG, id);
        e.dataTransfer.effectAllowed = "move";
        setDragging(id);
      },
      onDragOver: (e: DragEvent) => {
        if (dragging && id !== "hero") e.preventDefault();
      },
      onDragEnd: () => setDragging(undefined),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        if (
          dragging &&
          dragging !== "hero" &&
          id !== "hero" &&
          visible.includes(dragging) &&
          e.dataTransfer.getData(DRAG) === dragging
        )
          change(dragging, id);
        setDragging(undefined);
      },
    };
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent className="map-dialog">
        <DialogTitle>전체 구성 보기</DialogTitle>
        <DialogDescription>
          {tabs ? "기존 탭 구성에서는 선택한 탭의 내용을 보여요." : "내용이 있는 공개 예정 영역만 보여요."}{" "}
          영역을 누르면 편집할 수 있어요. 순서를 끌거나 화살표로 바꾸면 초안에 저장돼요.
        </DialogDescription>
        <div className="map-columns">
          <div className="map-scroll" ref={setFrame}>
            <div
              className="map-stage"
              style={{
                height: metric.height,
                width: Math.min(WIDTH * metric.scale, frame?.clientWidth ?? WIDTH),
              }}
            >
              <div
                ref={sheet}
                inert
                className="map-page"
                style={{ width: WIDTH, transform: "scale(" + metric.scale + ")" }}
              >
                <BusinessTemplate content={content} ownerId={ownerId} preview current={selected} />
              </div>
              {metric.areas.map(({ id, top, height }) => (
                <button
                  type="button"
                  key={id}
                  className="map-region"
                  aria-label={labelFor(content, id) + " 화면 편집"}
                  aria-current={selected === id}
                  style={{ top, height }}
                  {...dnd(id)}
                  onClick={() => select(id)}
                >
                  <span>{labelFor(content, id)}</span>
                </button>
              ))}
            </div>
          </div>
          <ol className="map-list" aria-label="공개 예정 순서">
            {(["hero", ...visible] as SitePart[]).map((id, i) => {
              const label = labelFor(content, id);
              const index = i - 1;
              return (
                <li key={id} {...dnd(id)} data-selected={selected === id}>
                  <button
                    type="button"
                    className="map-label"
                    onClick={() => select(id)}
                    aria-label={label + " 편집"}
                  >
                    {id !== "hero" && <GripVertical size={16} />}
                    <span>{label}</span>
                  </button>
                  {id !== "hero" && (
                    <>
                      <button
                        aria-label={label + " 위로"}
                        disabled={!index}
                        onClick={() => change(id, visible[index - 1])}
                      >
                        <ArrowUp size={17} />
                      </button>
                      <button
                        aria-label={label + " 아래로"}
                        disabled={index === visible.length - 1}
                        onClick={() => change(id, visible[index + 1])}
                      >
                        <ArrowDown size={17} />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <div className="map-tools">
          <button type="button" onClick={() => setFit((prev) => !prev)}>
            {fit ? "크게 보기" : "한눈에 보기"}
          </button>
          <p className="map-hint" role="status">
            {selected === "hero"
              ? "표지는 첫 번째에 고정돼요."
              : visible.includes(selected)
                ? labelFor(content, selected) + " · " + (visible.indexOf(selected) + 2) + "번째 영역"
                : "숨긴 영역과 빈 영역은 페이지 구성에서 수정할 수 있어요."}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
