"use client";
import { useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { ArrowLeft, ArrowRight, Check, PencilLine, X } from "lucide-react";
import { canvasField, readCanvasText, writeCanvasText, type CanvasField } from "@/lib/canvas-text";
import type { SitePart } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";
import type { ChangeSite } from "./site-builder";

type Selection = CanvasField & { initial?: string; fallback: string };
type Target = { node: HTMLElement; field: CanvasField };

// Work in the order the user can see. Hidden sections, inactive slides, and
// the closed part of a FAQ are not stops. Keep repeated sections independent.
function targetOf(node: HTMLElement): Target | undefined {
  const part = node.closest<HTMLElement>("[data-part]")?.dataset.part as SitePart | undefined;
  const path = node.dataset.path;
  if (!part || !path || node.closest("a,button,form,[hidden]")) return;
  if (node.matches(".fo-eyebrow") && path.endsWith("Title")) return;
  const field = canvasField(part, path);
  if (!field) return;
  if (node.matches("article,figure")) {
    const body = node.querySelector<HTMLElement>(node.matches("figure") ? "blockquote" : "h3");
    if (!body) return;
    node = body;
  }
  return { node, field };
}

function PageInput({
  input,
  value,
  change,
  done,
  cancel,
  step,
}: {
  input: Selection;
  value: string;
  change: (v: string) => void;
  done: () => void;
  cancel: () => void;
  step: (delta: number) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
    const frame = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const view = el.closest(".work-canvas")?.getBoundingClientRect();
      if (view && (rect.top < view.top + 78 || rect.bottom > view.bottom - 18))
        el.scrollIntoView({
          block: rect.height > view.height * 0.7 ? "start" : "center",
          behavior: "instant",
        });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <span className="canvas-writing">
      {/* Use the placeholder when empty. A zero-width shadow collapses
          flex children such as a review author's name to a 0px textarea. */}
      <span aria-hidden="true">{(value || input.label) + "\u200b"}</span>
      <textarea
        ref={box}
        rows={1}
        aria-label={input.label}
        data-field={input.path}
        maxLength={input.limit}
        value={value}
        placeholder={input.label}
        enterKeyHint={input.multiline ? "enter" : "done"}
        onChange={(e) => change(input.multiline ? e.target.value : e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
          if (e.key === "Enter" && (!input.multiline || e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            done();
          }
          if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }
        }}
      />
    </span>
  );
}

export function useCanvasWriting(
  frame: RefObject<HTMLDivElement | null>,
  content: SiteContent,
  change: ChangeSite,
  begin: (part: SitePart, path: string) => void,
) {
  const [selection, setSelection] = useState<Selection>();
  const close = () => setSelection(undefined);
  const value = selection ? (readCanvasText(content, selection) ?? selection.fallback) : "";
  function activate({ node, field }: Target) {
    const initial = readCanvasText(content, field);
    begin(field.part, field.path);
    setSelection({
      ...field,
      initial,
      fallback:
        field.path === "heroTitle"
          ? content.name
          : field.path.startsWith("headings.")
            ? (node.textContent?.trim() ?? "")
            : "",
    });
  }
  function write(next: string | undefined) {
    if (selection) change((old) => writeCanvasText(old, selection, next));
  }
  function finish() {
    if (selection) {
      const section = frame.current?.querySelector<HTMLElement>('[data-part="' + selection.part + '"]');
      section?.focus({ preventScroll: true });
    }
    close();
  }
  function cancel() {
    if (selection && readCanvasText(content, selection) !== selection.initial) write(selection.initial);
    finish();
  }
  function step(delta: number) {
    const list: Target[] = [];
    for (const element of frame.current?.querySelectorAll<HTMLElement>("[data-part] [data-path]") ?? []) {
      const target = targetOf(element);
      if (!target || !target.node.getClientRects().length) continue;
      if (
        target.field.path === "name" &&
        target.field.part !== "hero" &&
        !(selection?.path === "name" && selection.part === target.field.part)
      )
        continue;
      list.push(target);
    }
    // The description list's markup is label then value, while the cover
    // presents the value above the label. Follow the visible order.
    for (let i = 1; i < list.length; i++) {
      const path = list[i].field.path;
      if (
        path.startsWith("highlights.") &&
        path.endsWith(".value") &&
        list[i - 1].field.path === path.replace(/\.value$/, ".label")
      ) {
        [list[i - 1], list[i]] = [list[i], list[i - 1]];
      }
    }
    const index = list.findIndex(
      ({ field }) => field.part === selection?.part && field.path === selection?.path,
    );
    const next = selection
      ? list[index + delta]
      : (list.find(({ field }) => field.path === "name") ?? list[0]);
    if (next) activate(next);
    else finish();
  }
  function click(e: MouseEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement;
    if (el.closest("input,textarea,select,label,button,a,.canvas-writing")) return;
    const node = el.closest<HTMLElement>("[data-path]");
    const hit = node && targetOf(node);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    activate(hit);
  }
  // A freshly added row has no DOM node yet. Activate its text field in
  // the same update that inserts it, including on touch screens.
  function startField(part: SitePart, path: string) {
    const field = canvasField(part, path);
    if (!field) return;
    begin(part, path);
    setSelection({ ...field, initial: "", fallback: "" });
  }
  const inline = selection && {
    part: selection.part,
    path: selection.path,
    editor: (
      <PageInput
        key={selection.part + ":" + selection.path}
        input={selection}
        value={value}
        change={write}
        done={() => {
          const match = /^highlights\.(\d+)\.value$/.exec(selection.path);
          if (match && value.trim() && !content.highlights?.[Number(match[1])]?.label) step(1);
          else finish();
        }}
        cancel={cancel}
        step={step}
      />
    ),
  };
  const toolbar = selection ? (
    <div className="writing-tools" role="group" aria-label="바로 쓰기">
      <b>{selection.label}</b>
      <small>
        {value.length} / {selection.limit}
      </small>
      <button type="button" aria-label="이전 문구" title="이전 문구 (Shift+Tab)" onClick={() => step(-1)}>
        <ArrowLeft />
      </button>
      <button type="button" aria-label="다음 문구" title="다음 문구 (Tab)" onClick={() => step(1)}>
        <span>다음 문구</span>
        <ArrowRight />
      </button>
      <button type="button" aria-label="방금 쓴 문구 취소" title="문구 취소 (Esc)" onClick={cancel}>
        <X />
      </button>
      <button type="button" className="write-done" onClick={finish}>
        <Check />
        완료
      </button>
    </div>
  ) : null;
  const start = (
    <button className="writing-start" onClick={() => step(1)}>
      <PencilLine size={16} />
      문구 바꾸기
    </button>
  );
  return { inline, click, close, start, startField, toolbar };
}
