import { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { CanvasObject } from "@/lib/schema";

type TextBox = Extract<CanvasObject, { type: "text" }>;
type ColorKey = "color" | "fill";
const labels = { color: "글자색", fill: "배경색" };
const colors = [
  ["검정", "#000000"],
  ["먹색", "#20242b"],
  ["짙은 회색", "#58616b"],
  ["은회색", "#cdd3da"],
  ["흰색", "#ffffff"],
  ["와인", "#8b243d"],
  ["갈색", "#824527"],
  ["진녹색", "#175442"],
  ["남색", "#173a70"],
  ["짙은 보라", "#562b73"],
  ["빨강", "#d03738"],
  ["주황", "#ef7329"],
  ["초록", "#218859"],
  ["파랑", "#2165d5"],
  ["보라", "#8252c8"],
  ["연분홍", "#ffdae2"],
  ["크림", "#fff1c7"],
  ["민트", "#c7efe2"],
  ["하늘색", "#d2e8ff"],
  ["연보라", "#eaddff"],
] as const;
function nameOf(value: string | null) {
  return value === null ? "투명" : (colors.find(([, hex]) => hex === value.toLowerCase())?.[0] ?? "기존 색");
}

export function ObjectColors({ item, update }: { item: TextBox; update: (item: TextBox) => void }) {
  const [open, setOpen] = useState<ColorKey>();
  const [original] = useState({ color: item.color, fill: item.fill });
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const panel = root.current?.closest(".sidebar-body");
    if (!panel) return;
    if (open && window.matchMedia("(max-width: 900px)").matches) panel.scrollTop = 0;
    else if (open) root.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    else if (trigger.current) trigger.current.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [open]);
  function close() {
    setOpen(undefined);
    trigger.current?.focus({ preventScroll: true });
  }
  function pick(value: string | null) {
    if (open === "fill" && item.fill !== value) update({ ...item, fill: value });
    if (open === "color" && value && item.color !== value) update({ ...item, color: value });
    close();
  }
  return (
    <div
      className="box-palette"
      ref={root}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          close();
        }
      }}
    >
      <div className="object-colors">
        {(["color", "fill"] as const).map((key) => (
          <button
            type="button"
            key={key}
            aria-expanded={key === open}
            aria-controls={key === open ? id : undefined}
            aria-label={labels[key] + " 선택, " + nameOf(item[key])}
            onClick={(e) => {
              trigger.current = e.currentTarget;
              setOpen(open === key ? undefined : key);
            }}
          >
            <span
              className="box-swatch"
              data-clear={item[key] === null || undefined}
              style={{ backgroundColor: item[key] ?? undefined }}
            />
            {labels[key]} <ChevronDown aria-hidden />
          </button>
        ))}
      </div>
      {open && (
        <div id={id} className="box-colors" role="group" aria-label={labels[open] + " 목록"}>
          <p>
            {labels[open]} · {nameOf(item[open])}
          </p>
          <div className="box-color-list">
            {colors.map(([name, hex]) => {
              const active = item[open]?.toLowerCase() === hex;
              return (
                <button
                  type="button"
                  key={hex}
                  aria-label={name}
                  title={name}
                  aria-pressed={active}
                  onClick={() => pick(hex)}
                >
                  <span className="box-swatch" style={{ backgroundColor: hex }}>
                    {active && <Check aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
          {open === "fill" && (
            <button className="box-choice" type="button" aria-pressed={!item.fill} onClick={() => pick(null)}>
              <span className="box-swatch" data-clear /> 투명 배경
            </button>
          )}
          {nameOf(original[open]) === "기존 색" && (
            <button
              className="box-choice"
              type="button"
              aria-pressed={item[open] === original[open]}
              onClick={() => pick(original[open])}
            >
              <span className="box-swatch" style={{ backgroundColor: original[open] ?? undefined }} /> 기존 색
            </button>
          )}
        </div>
      )}
      {item.fill?.toLowerCase() === item.color.toLowerCase() && (
        <p role="status">글자와 배경이 같은 색이라 글이 보이지 않아요.</p>
      )}
    </div>
  );
}
