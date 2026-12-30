import type { CanvasObject, SiteContent, SiteImage } from "./schema";
import type { SitePart } from "./page-model";

export const MAX_OBJECTS = 40;
export type Placement = Pick<CanvasObject, "x" | "y" | "width" | "height">;
export type PointerPosition = { x: number; y: number };
export type Action = "move" | "nw" | "ne" | "sw" | "se";

const clamp = (n: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(max, n)) * 1000) / 1000;

export function constrainBox({ x, y, width, height }: Placement): Placement {
  width = clamp(width, 5, 100);
  height = clamp(height, 0.1, 100);
  return { x: clamp(x, 0, 100 - width), y: clamp(y, 0, 100 - height), width, height };
}

// Translate viewport pixels once, using the measured (possibly zoomed)
// section. Only the final rectangle is committed to the document.
export function transformBox(
  box: Placement,
  action: Action,
  dx: number,
  dy: number,
  bounds: { width: number; height: number },
  snap = true,
  proportional = false,
) {
  if (!bounds.width || !bounds.height) return box;
  const x = (dx * 100) / bounds.width;
  const y = (dy * 100) / bounds.height;
  if (action === "move") {
    const center = (n: number, size: number, pixels: number) =>
      snap && Math.abs(((n + size / 2 - 50) * pixels) / 100) < 5 ? (100 - size) / 2 : n;
    return constrainBox({
      ...box,
      x: center(box.x + x, box.width, bounds.width),
      y: center(box.y + y, box.height, bounds.height),
    });
  }
  const left = action.endsWith("w"),
    top = action.startsWith("n");
  const right = box.x + box.width,
    bottom = box.y + box.height;
  const maxW = left ? right : 100 - box.x,
    maxH = top ? bottom : 100 - box.y;
  const minW = Math.min(box.width, Math.max(5, 3200 / bounds.width));
  const minH = Math.min(box.height, Math.max(0.1, 2800 / bounds.height));
  let width = clamp(box.width + (left ? -x : x), minW, maxW);
  let height = clamp(box.height + (top ? -y : y), minH, maxH);
  if (proportional) {
    const ratio = Math.abs(dx) > Math.abs(dy) ? width / box.width : height / box.height;
    const scale = Math.max(
      minW / box.width,
      minH / box.height,
      Math.min(maxW / box.width, maxH / box.height, ratio),
    );
    width = box.width * scale;
    height = box.height * scale;
  }
  return constrainBox({ x: left ? right - width : box.x, y: top ? bottom - height : box.y, width, height });
}

export function createObject(
  part: SitePart,
  bounds: { width: number; height: number },
  center: PointerPosition,
  image?: SiteImage,
): CanvasObject {
  const aspect = image ? image.width / image.height : 3.5;
  const width = image ? Math.min(46, (46 * bounds.height * aspect) / bounds.width) : 48;
  const height = clamp(
    (width * bounds.width) / (aspect * bounds.height),
    Math.min(55, 4600 / bounds.height),
    72,
  );
  const box = constrainBox({ width, height, x: center.x - width / 2, y: center.y - height / 2 });
  const base = { id: crypto.randomUUID(), part, ...box };
  if (image) return { ...base, type: "image", image, alt: "", round: 0 };
  return {
    ...base,
    type: "text",
    text: "",
    color: "#20242b",
    fill: "#ffffff",
    size: 32,
    bold: true,
    align: "center",
  };
}

export function copyObject(item: CanvasObject, part: SitePart = item.part): CanvasObject {
  const offset = part === item.part ? 3 : 0;
  const shift = (n: number, size: number) => (n + size + offset <= 100 ? n + offset : n - offset);
  const box = constrainBox({ ...item, x: shift(item.x, item.width), y: shift(item.y, item.height) });
  return { ...structuredClone(item), id: crypto.randomUUID(), part, ...box };
}

export function editObject(content: SiteContent, item: CanvasObject) {
  return { ...content, objects: content.objects?.map((entry) => (entry.id === item.id ? item : entry)) };
}

export function deleteObject(content: SiteContent, id: string) {
  const next = { ...content, objects: content.objects?.filter((item) => item.id !== id) };
  if (!next.objects?.length) delete next.objects;
  return next;
}

export function stackObject(content: SiteContent, id: string, towardsFront: boolean) {
  const objects = [...(content.objects ?? [])];
  const index = objects.findIndex((item) => item.id === id);
  if (index < 0) return content;
  const [item] = objects.splice(index, 1);
  if (towardsFront) objects.push(item);
  else objects.unshift(item);
  return { ...content, objects };
}
