"use client";
import { useRef, useState, type ClipboardEvent, type RefObject } from "react";
import { editorSteps } from "@/lib/editor-guide";
import {
  copyObject,
  createObject,
  editObject,
  deleteObject,
  MAX_OBJECTS,
  stackObject,
  type PointerPosition,
} from "@/lib/canvas-objects";
import type { CanvasObject, SiteContent, SiteImage } from "@/lib/schema";
import type { SitePart } from "@/lib/page-model";
import type { ChangeSite } from "@/components/site-builder";
import { objectPosition, type EditLayer } from "@/components/canvas-layer";
import { FreeFrame } from "@/components/free-frame";
import { ObjectTools } from "@/components/object-tools";

type PhotoObject = Extract<CanvasObject, { type: "image" }>;

const localObject = "application/x-modu-placement";

function acceptsPaste(e: ClipboardEvent) {
  return (
    e.target instanceof Element &&
    !e.target.closest('input,textarea,select,[contenteditable],[role="dialog"]') &&
    !!e.target.closest(".work-canvas,.insert-ribbon,.studio-map")
  );
}

type Options = {
  enabled: boolean;
  locked: boolean;
  content: SiteContent;
  part: SitePart;
  canvas: RefObject<HTMLDivElement | null>;
  change: ChangeSite;
  notify: (message: string) => void;
  onSelect: (item: CanvasObject, inspect: boolean) => void;
  enableFree: (item: CanvasObject) => void;
  pasteImage: (file: File, place: (image: SiteImage) => void) => void;
  onClear: () => void;
  onCrop: (item: PhotoObject, ratio: number) => void;
};

export function useFreeObjects({
  enabled,
  locked,
  content,
  part,
  canvas,
  change,
  notify,
  onSelect,
  enableFree,
  pasteImage,
  onClear,
  onCrop,
}: Options) {
  const clipboard = useRef<{ token: string; item: CanvasObject }>(null);
  const parts = editorSteps(content).filter(
    (id): id is SitePart => id !== "overview" && id !== "menu" && id !== "review",
  );
  const [selection, select] = useState<{ id: string; typing: boolean }>();
  const active = enabled
    ? content.objects?.find((item) => item.id === selection?.id && item.part === part)
    : undefined;
  const available = (content.objects?.length ?? 0) < MAX_OBJECTS;
  function dismiss() {
    select(undefined);
  }
  function clear() {
    dismiss();
    onClear();
  }
  function choose(item: CanvasObject, typing = false, inspect = false) {
    select({ id: item.id, typing });
    onSelect(item, inspect);
  }
  function update(item: CanvasObject) {
    change((c) => editObject(c, item));
  }
  function remove(item: CanvasObject) {
    change((c) => deleteObject(c, item.id));
    clear();
    notify("삭제했어요. 실행 취소로 되돌릴 수 있어요.");
  }
  function reveal(item: CanvasObject) {
    requestAnimationFrame(() => {
      const el = canvas.current?.querySelector<HTMLElement>('[data-object="' + item.id + '"]');
      if (!el?.contains(document.activeElement)) el?.focus({ preventScroll: true });
    });
  }
  function append(item: CanvasObject, typing = false) {
    if (!available) return notify("사진과 글상자는 모두 " + MAX_OBJECTS + "개까지 추가할 수 있어요.");
    change((c) => ({ ...c, objects: [...(c.objects ?? []), item] }));
    choose(item, typing);
    reveal(item);
  }
  function duplicate(item: CanvasObject) {
    append(copyObject(item));
  }
  function inspect(item: CanvasObject) {
    if (locked) return;
    if (!enabled) enableFree(item);
    choose(item, false, true);
    reveal(item);
  }
  function relocate(item: CanvasObject, nextPart: SitePart) {
    if (locked || !parts.includes(nextPart) || item.part === nextPart) return;
    const next = { ...item, part: nextPart };
    update(next);
    inspect(next);
  }
  // Keep rich copies local to this editor instance. Never deserialize a
  // canvas object, a file ID, or account data from the system clipboard.
  function onCopy(e: ClipboardEvent) {
    if (!enabled || locked || !active || !acceptsPaste(e) || window.getSelection()?.toString()) return;
    const token = crypto.randomUUID();
    e.clipboardData.setData("text/plain", active.type === "text" ? active.text : active.alt || "사진");
    e.clipboardData.setData(localObject, token);
    e.preventDefault();
    clipboard.current = { token, item: active };
  }
  function onPaste(e: ClipboardEvent) {
    if (!enabled || locked || !acceptsPaste(e)) return;
    const snapshot = clipboard.current;
    if (snapshot && snapshot.token === e.clipboardData.getData(localObject)) {
      e.preventDefault();
      append(copyObject(snapshot.item, part));
      return;
    }
    const photo = Array.from(e.clipboardData.files).find((file) => file.type.startsWith("image/"));
    if (photo) {
      e.preventDefault();
      if (!available) return notify("사진과 글상자는 모두 " + MAX_OBJECTS + "개까지 추가할 수 있어요.");
      pasteImage(photo, (image) => insert(image));
      return;
    }
    const value = e.clipboardData.getData("text/plain");
    if (!value.trim()) return;
    e.preventDefault();
    if (value.length > 300) return notify("글상자 하나에 300자까지 넣을 수 있어요.");
    insert(undefined, undefined, value);
  }
  function insert(image?: SiteImage, where?: { part: SitePart; point: PointerPosition }, text?: string) {
    const root = canvas.current;
    if (!root || !enabled) return;
    const view = root.getBoundingClientRect();
    const region = (id: SitePart) => root.querySelector<HTMLElement>('[data-part="' + id + '"]');
    let el = region(where?.part ?? part);
    const area = el?.getBoundingClientRect();
    if (!where && (!area || area.bottom <= view.top + 110 || area.top >= view.bottom - 40)) {
      const center = document.elementFromPoint(view.left + view.width / 2, view.top + view.height * 0.48);
      el = center?.closest<HTMLElement>("[data-part]") ?? el;
    }
    if (!el || !root.contains(el)) return;
    const rect = el.getBoundingClientRect();
    if (!rect.height || !rect.width) return;
    const start = Math.max(view.top + 62, rect.top);
    const end = Math.min(view.bottom, rect.bottom);
    const center = where?.point ?? {
      x: 50,
      y: start >= end ? 50 : ((start + (end - start) * 0.5 - rect.top) * 100) / rect.height,
    };
    const section = el.dataset.part as SitePart;
    // A phone's photo drawer can cover most of the canvas during insertion.
    // Prefer the large photograph over the site name and contact buttons.
    const photo =
      section === "hero" && el.querySelector<HTMLElement>('[data-picture="hero"]')?.getBoundingClientRect();
    if (
      !where &&
      photo &&
      photo.width >= rect.width * 0.45 &&
      photo.height >= rect.height * 0.25 &&
      photo.bottom > view.top &&
      (photo.top < view.bottom || view.width < 600)
    ) {
      center.x = ((photo.left + photo.width * 0.5 - rect.left) * 100) / rect.width;
      center.y = ((photo.top + photo.height * 0.5 - rect.top) * 100) / rect.height;
    }
    const next = createObject(section, rect, center, image);
    append(text && next.type === "text" ? { ...next, text } : next, !image && !text);
  }

  function replace(item: PhotoObject, image: SiteImage) {
    // Preserve the frame and crop for an independent placement.
    const next = { ...item, image: { ...image, ...(item.image.crop && { crop: item.image.crop }) } };
    update(next);
    choose(next);
    notify("선택한 사진만 교체했어요.");
  }
  const guidedLayer: EditLayer = (item, face) => (
    <div
      role="button"
      key={item.id}
      className="layer-box open-placement"
      data-object={item.id}
      tabIndex={locked ? -1 : 0}
      aria-label={
        (item.type === "image" ? "사진 " + item.alt : "글상자 " + item.text.slice(0, 25)) +
        " 자유편집으로 열기"
      }
      title="자유편집으로 열기"
      style={objectPosition(item)}
      onClick={(e) => {
        e.stopPropagation();
        inspect(item);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          inspect(item);
        }
      }}
    >
      {item.type === "text" && !item.text ? <span className="layer-placeholder">글을 입력하세요</span> : face}
    </div>
  );
  const layer: EditLayer = (item, face) => (
    <FreeFrame
      key={item.id}
      item={item}
      selected={active?.id === item.id}
      typing={!!selection?.typing}
      disabled={locked}
      choose={(type) => choose(item, type)}
      clear={clear}
      update={update}
      duplicate={() => duplicate(item)}
      remove={() => remove(item)}
    >
      {face}
    </FreeFrame>
  );
  const tools = active && (
    <ObjectTools
      item={active}
      content={content}
      parts={parts}
      relocate={(part) => relocate(active, part)}
      disabled={locked}
      update={update}
      order={(front) => change((c) => stackObject(c, active.id, front))}
      duplicate={() => duplicate(active)}
      remove={() => remove(active)}
      clear={clear}
      crop={() => {
        if (active.type !== "image") return;
        const frame = canvas.current?.querySelector<HTMLElement>('[data-object="' + active.id + '"]');
        const rect = frame?.getBoundingClientRect();
        onCrop(active, rect?.height ? rect.width / rect.height : 1);
      }}
    />
  );
  return {
    onCopy,
    onPaste,
    inspect,
    parts,
    guidedLayer,
    active,
    typing: !!active && !!selection?.typing,
    layer,
    tools,
    insert,
    replace,
    update,
    choose,
    dismiss,
    clear,
    reveal,
    remove,
    duplicate,
  };
}
