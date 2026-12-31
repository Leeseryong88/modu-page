"use client";
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { transformBox, type Action, type Placement } from "@/lib/canvas-objects";
import type { CanvasObject } from "@/lib/schema";
import { objectPosition } from "./canvas-layer";

type Gesture = {
  id: number;
  action: Action;
  x: number;
  y: number;
  bounds: DOMRect;
  original: CanvasObject;
  last?: Placement;
};

type Props = {
  item: CanvasObject;
  children: ReactNode;
  selected: boolean;
  typing: boolean;
  disabled: boolean;
  choose: (type: boolean, inspect?: boolean) => void;
  update: (item: CanvasObject) => void;
  clear: () => void;
  duplicate: () => void;
  remove: () => void;
};

// Movement is local until pointerup. Escape, pointercancel and losing capture
// discard the gesture, and one undo reverses the entire drag.
export function FreeFrame({
  item,
  children,
  selected,
  typing,
  disabled,
  choose,
  update,
  clear,
  duplicate,
  remove,
}: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const start = useRef<Gesture>(null);
  const [box, setBox] = useState<Placement>();
  const suppressClick = useRef(false);
  const editing = selected && typing && item.type === "text";

  useLayoutEffect(() => {
    const el = input.current;
    if (!editing || !el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  // Opening the phone inspector, rotating or bringing up the keyboard can
  // cover an existing selection. Scroll only the page, and only when needed.
  useLayoutEffect(() => {
    const node = frame.current;
    const canvas = node?.closest<HTMLElement>(".work-canvas");
    if (!selected || !node || !canvas) return;
    const reveal = () => {
      if (start.current) return;
      const view = canvas.getBoundingClientRect();
      const header = canvas.querySelector(".fo-header")?.getBoundingClientRect();
      const top = Math.max(view.top, header?.bottom ?? view.top);
      const rect = node.getBoundingClientRect();
      if (view.bottom <= top || !rect.height) return;
      if (rect.top >= top + 10 && rect.bottom <= view.bottom - 10) return;
      const delta = rect.top + rect.height / 2 - (top + view.bottom) / 2;
      if (Math.abs(delta) > 1) canvas.scrollBy({ top: delta, behavior: "instant" });
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(canvas);
    observer.observe(node);
    reveal();
    return () => observer.disconnect();
  }, [selected, editing, item.part, item.y, item.height]);

  function stop() {
    start.current = null;
    setBox(undefined);
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !e.isPrimary || e.button !== 0 || e.target === input.current) return;
    const node = e.currentTarget;
    const bounds = node.parentElement?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    const action = ((e.target as HTMLElement).closest<HTMLElement>("[data-handle]")?.dataset.handle ??
      "move") as Action;
    e.stopPropagation();
    e.preventDefault();
    node.focus({ preventScroll: true });
    node.setPointerCapture(e.pointerId);
    suppressClick.current = false;
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, bounds, action, original: item };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const gesture = start.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    const x = e.clientX - gesture.x,
      y = e.clientY - gesture.y;
    if (!gesture.last && Math.hypot(x, y) < 3) return;
    const next = transformBox(gesture.original, gesture.action, x, y, gesture.bounds, !e.altKey, e.shiftKey);
    gesture.last = next;
    setBox(next);
    suppressClick.current = true;
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const gesture = start.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    const { last, original } = gesture;
    stop();
    if (disabled) return;
    if (last && item === original) {
      choose(false);
      update({ ...item, ...last });
    }
  }
  function key(e: KeyboardEvent<HTMLElement>) {
    if (disabled || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.target === input.current) {
      if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        e.stopPropagation();
        choose(false);
        frame.current?.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === "Escape") {
      stop();
      clear();
    } else if (e.key === "Backspace" || e.key === "Delete") remove();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") duplicate();
    else if (e.key === "Enter" || e.key === " ") choose(item.type === "text", item.type === "image");
    else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      const pixels = e.shiftKey ? 10 : 1;
      const bounds = frame.current?.parentElement?.getBoundingClientRect();
      if (!bounds) return;
      const dx = e.key === "ArrowLeft" ? -pixels : e.key === "ArrowRight" ? pixels : 0;
      const dy = e.key === "ArrowUp" ? -pixels : e.key === "ArrowDown" ? pixels : 0;
      choose(false);
      update({ ...item, ...transformBox(item, e.altKey ? "se" : "move", dx, dy, bounds, false) });
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const active = selected || !!box;
  const target = box ?? item;
  const name = item.type === "image" ? "사진 " + item.alt : "글상자 " + item.text.slice(0, 25);
  return (
    <>
      {box && Math.abs(box.x + box.width / 2 - 50) < 0.002 && <span className="snap-vertical" />}
      {box && Math.abs(box.y + box.height / 2 - 50) < 0.002 && <span className="snap-horizontal" />}
      <div
        className="layer-box free-frame"
        ref={frame}
        role="group"
        tabIndex={disabled ? -1 : 0}
        data-object={item.id}
        data-active={active}
        data-moving={!!box || undefined}
        aria-label={name.trim()}
        aria-roledescription="자유편집 요소"
        aria-keyshortcuts="Enter Delete ArrowUp ArrowDown ArrowLeft ArrowRight Control+d Meta+d Control+c Meta+c Control+v Meta+v"
        style={objectPosition(target)}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onLostPointerCapture={stop}
        onPointerCancel={stop}
        onKeyDown={key}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || suppressClick.current || e.target === input.current) return;
          const handle = (e.target as HTMLElement).closest("[data-handle]");
          choose(item.type === "text" && !handle, item.type === "image" && !handle);
        }}
      >
        {editing && !box ? (
          <textarea
            ref={input}
            value={item.text}
            maxLength={300}
            aria-label="글상자 내용"
            placeholder="글을 입력하세요"
            data-field={"object-" + item.id}
            disabled={disabled}
            onChange={(e) => update({ ...item, text: e.target.value })}
            style={{
              color: item.color,
              background: item.fill ?? "transparent",
              fontWeight: item.bold ? 700 : 400,
              textAlign: item.align,
              fontSize: `clamp(var(--min-edit-size, 16px), ${item.size / 11}cqw, ${Math.max(16, item.size)}px)`,
            }}
          />
        ) : (
          children
        )}
        {item.type === "text" && !item.text && !editing && (
          <span className="layer-placeholder">글을 입력하세요</span>
        )}
        {active &&
          !disabled &&
          (["nw", "ne", "sw", "se"] as const).map((direction) => (
            <span key={direction} data-handle={direction} aria-hidden title="모서리를 끌어 크기 조절" />
          ))}
        {editing && !disabled && <span data-handle="move" aria-hidden title="끌어서 이동" />}
      </div>
    </>
  );
}
