"use client";
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { imageStyle } from "@/lib/image-layout";
import type { CanvasObject, SiteImage } from "@/lib/schema";
import type { SitePart } from "@/lib/page-model";
import "./canvas-layer.css";

export function objectPosition(item: Pick<CanvasObject, "x" | "y" | "width" | "height">) {
  return { left: item.x + "%", top: item.y + "%", width: item.width + "%", height: item.height + "%" };
}

type TextBox = Extract<CanvasObject, { type: "text" }>;

function TextFace({ item }: { item: TextBox }) {
  const box = useRef<HTMLDivElement>(null);
  // Keep the entire text in the chosen box. Re-measure on device changes
  // and after webfonts load, using local dimensions rather than page zoom.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const width = el.clientWidth,
        height = el.clientHeight;
      if (!width || !height) return;
      el.style.removeProperty("font-size");
      const max = parseFloat(getComputedStyle(el).fontSize);
      if (el.scrollHeight <= height && el.scrollWidth <= width) return;
      let low = 1,
        high = max;
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) / 2;
        el.style.fontSize = mid + "px";
        if (el.scrollHeight > height || el.scrollWidth > width) high = mid;
        else low = mid;
      }
      el.style.fontSize = low + "px";
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      document.fonts?.removeEventListener("loadingdone", fit);
      observer.disconnect();
    };
  }, [item]);
  return (
    <div
      className="layer-copy"
      ref={box}
      style={
        {
          textAlign: item.align,
          fontWeight: item.bold ? 700 : 400,
          color: item.color,
          backgroundColor: item.fill ?? "transparent",
          "--copy-size": item.size + "px",
          "--relative-size": item.size / 11 + "cqw",
        } as CSSProperties
      }
    >
      <span>{item.text}</span>
    </div>
  );
}

export type EditLayer = (item: CanvasObject, face: ReactNode) => ReactNode;

export function CanvasLayer({
  part,
  objects,
  source,
  edit,
}: {
  part: SitePart;
  objects: CanvasObject[];
  source: (image: SiteImage) => string;
  edit?: EditLayer;
}) {
  const items = objects.filter(
    (item) => item.part === part && (edit || item.type === "image" || item.text.trim()),
  );
  if (!items.length) return null;
  return (
    <div className="page-layers">
      {items.map((item) => {
        const face =
          item.type === "text" ? (
            <TextFace item={item} />
          ) : (
            <div className="layer-photo" style={{ borderRadius: item.round + "%" }}>
              <img
                src={source(item.image)}
                alt={item.alt}
                loading="lazy"
                draggable={false}
                style={imageStyle(item.image)}
              />
            </div>
          );
        return edit ? (
          edit(item, face)
        ) : (
          <div key={item.id} data-object={item.id} className="layer-box" style={objectPosition(item)}>
            {face}
          </div>
        );
      })}
    </div>
  );
}
