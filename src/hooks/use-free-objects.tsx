"use client";
import { useState, type RefObject } from "react";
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
import type { EditLayer } from "@/components/canvas-layer";
import { FreeFrame } from "@/components/free-frame";
import { ObjectTools } from "@/components/object-tools";

type PhotoObject = Extract<CanvasObject, { type: "image" }>;

type Options = {
  enabled: boolean;
  locked: boolean;
  content: SiteContent;
  part: SitePart;
  canvas: RefObject<HTMLDivElement | null>;
  change: ChangeSite;
  notify: (message: string) => void;
  onSelect: (item: CanvasObject, inspect: boolean) => void;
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
  onClear,
  onCrop,
}: Options) {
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
      el?.scrollIntoView({ block: "nearest", behavior: "instant" });
      if (item.type === "image") el?.focus({ preventScroll: true });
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
  function insert(image?: SiteImage, where?: { part: SitePart; point: PointerPosition }) {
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
    append(next, !image);
  }

  function replace(item: PhotoObject, image: SiteImage) {
    // Preserve the frame and crop for an independent placement.
    const next = { ...item, image: { ...image, ...(item.image.crop && { crop: item.image.crop }) } };
    update(next);
    choose(next);
    notify("선택한 사진만 교체했어요.");
  }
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
