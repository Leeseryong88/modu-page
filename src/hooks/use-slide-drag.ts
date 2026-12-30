"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject, type MouseEvent } from "react";
import type { SectionId } from "@/lib/page-model";

type Drag = { id: SectionId; pointer: number; startX: number; startY: number; y: number; paper: boolean };
type Target = { id: SectionId; top: number; bottom: number; label: number };
type Marker = { id: SectionId; target: SectionId; after: boolean; edge: number; label: number };

// A pointer gesture is always local to this map. Files and arbitrary drag
// payloads can't reorder slides. Capture on the pressed node to preserve taps.
export function useSlideDrag(
  viewport: RefObject<HTMLDivElement | null>,
  rows: Target[],
  move: (id: SectionId, target: SectionId) => void,
  disabled: boolean,
) {
  const [marker, setMarker] = useState<Marker>();
  const gesture = useRef<Drag | null>(null);
  const raf = useRef(0);
  const dragged = useRef(false);

  function cancel() {
    cancelAnimationFrame(raf.current);
    gesture.current = null;
    setMarker(undefined);
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  function begin(event: PointerEvent<HTMLElement>, id: SectionId, paper = false) {
    if (disabled || event.button !== 0 || !event.isPrimary || rows.length < 2) return;
    if (event.pointerType === "touch" && !event.currentTarget.matches(".strip-grip")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = false;
    gesture.current = {
      id,
      paper,
      startX: event.clientX,
      startY: event.clientY,
      y: event.clientY,
      pointer: event.pointerId,
    };
  }
  function position(g: Drag) {
    const box = viewport.current?.querySelector(".strip-body");
    if (!box) return;
    const y = g.y - box.getBoundingClientRect().top;
    const from = rows.findIndex((r) => r.id === g.id);
    if (from < 0) return;
    // Moving towards the middle of a slide crosses it. This keeps short
    // thumbnails, tall galleries and the more widely spaced labels usable.
    let to = from;
    const center = (row: Target) => (g.paper ? (row.top + row.bottom) / 2 : row.label);
    for (let i = 0; i < from; i++)
      if (y <= center(rows[i]) + 2) {
        to = i;
        break;
      }
    for (let i = from + 1; i < rows.length; i++) if (y >= center(rows[i]) - 2) to = i;
    const dest = rows[to];
    const after = to > from;
    return {
      id: g.id,
      target: dest.id,
      after,
      edge: after ? dest.bottom : dest.top,
      label: dest.label + (after ? 1 : -1) * 26,
    };
  }
  function scroll() {
    const g = gesture.current,
      box = viewport.current;
    if (!box || !g) return;
    const bounds = box.getBoundingClientRect();
    const direction = g.y < bounds.top + 32 ? -1 : g.y > bounds.bottom - 32 ? 1 : 0;
    if (direction) {
      box.scrollTop += direction * 8;
      setMarker(position(g));
    }
    raf.current = requestAnimationFrame(scroll);
  }
  function drag(e: PointerEvent) {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointer) return;
    g.y = e.clientY;
    if (!dragged.current) {
      if (Math.hypot(e.clientX - g.startX, g.y - g.startY) < 5) return;
      dragged.current = true;
      raf.current = requestAnimationFrame(scroll);
    }
    e.preventDefault();
    setMarker(position(g));
  }
  function end(e: PointerEvent) {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointer) return;
    const target = position({ ...g, y: e.clientY });
    cancel();
    if (disabled || !dragged.current || !target || target.id === target.target) return;
    const bounds = viewport.current?.getBoundingClientRect();
    if (bounds && e.clientX >= bounds.left - 25 && e.clientX <= bounds.right + 25)
      move(target.id, target.target);
  }
  function suppress(e: MouseEvent) {
    if (!dragged.current || !e.detail) return;
    e.stopPropagation();
    e.preventDefault();
    dragged.current = false;
  }
  return {
    begin,
    marker,
    events: {
      onPointerDownCapture: () => {
        dragged.current = false;
      },
      onPointerMove: drag,
      onPointerUp: end,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onClickCapture: suppress,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Escape" && gesture.current) {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      },
    },
  };
}
