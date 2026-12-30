import { Children, useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import { imageStyle } from "@/lib/image-layout";
import { projectBefore } from "@/lib/experience";

type Rows = SiteContent["projects"];

export function ProjectFocus({
  rows,
  children,
  flowers,
  action,
  at,
  editing,
  previewIndex,
}: {
  rows: Rows;
  children: ReactNode;
  flowers: boolean;
  action: (title: string) => ReactNode;
  at: (path: string) => ReactNode;
  editing?: { index?: number; select: (index: number) => void };
  previewIndex?: number;
}) {
  const [selected, setSelected] = useState(() =>
    previewIndex === undefined ? "" : (rows[previewIndex]?.id ?? ""),
  );
  const index =
    editing?.index !== undefined && rows[editing.index]
      ? editing.index
      : Math.max(
          0,
          rows.findIndex((p) => p.id === selected),
        );
  const item = rows[index];
  const path = "projects." + index;
  if (!item) return null;
  return (
    <div className="fo-selection" data-arrange={flowers ? "petals" : "course"}>
      <div className="fo-picked">{Children.toArray(children)[index]}</div>
      <div className="fo-pick-copy">
        <div className="fo-choices" role="group" aria-label={flowers ? "꽃 선물 고르기" : "코스 고르기"}>
          {rows.map((r, i) => (
            <button
              type="button"
              aria-pressed={i === index}
              key={r.id}
              onClick={() => {
                setSelected(r.id);
                editing?.select(i);
              }}
              aria-label={r.title || i + 1 + "번째 사진"}
            >
              {flowers ? r.meta || r.title || i + 1 + "번째 사진" : String(i + 1).padStart(2, "0")}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {!flowers && (item.meta || at(path + ".meta")) && (
            <span className="fo-num" data-path={path + ".meta"}>
              {at(path + ".meta") ?? item.meta}
            </span>
          )}
          <h3 data-path={path + ".title"}>
            {at(path + ".title") ?? (item.title || (editing && "사진 제목"))}
          </h3>
          {(item.description || at(path + ".description")) && (
            <p data-path={path + ".description"}>{at(path + ".description") ?? item.description}</p>
          )}
        </div>
        {action(item.title)}
      </div>
    </div>
  );
}

// The comparison is linked by project IDs in one gallery. It remains valid
// after sorting and cannot read a photo in any other or hidden section.
export function ProjectComparison({
  rows,
  selected,
  imageSource,
}: {
  rows: Rows;
  selected: Rows[number];
  imageSource: (image: NonNullable<Rows[number]["image"]>) => string;
}) {
  const [percent, move] = useState(50);
  const before = projectBefore(rows, selected);
  if (!before?.image || !selected.image) return null;
  return (
    <div className="fo-compare" role="group" aria-label="사진 전후 비교">
      <div
        className="fo-split-photo"
        data-wide={
          selected.image.width / selected.image.height > 1.6 && before.image.width / before.image.height > 1.6
        }
      >
        <img
          src={imageSource(selected.image)}
          alt={"변경 후 · " + selected.title}
          style={imageStyle(selected.image)}
        />
        <div style={{ clipPath: "inset(0 " + (100 - percent) + "% 0 0)" }}>
          <img
            src={imageSource(before.image)}
            alt={"변경 전 · " + before.title}
            style={imageStyle(before.image)}
          />
        </div>
        {percent >= 30 && (
          <span className="fo-before" aria-hidden="true">
            변경 전
          </span>
        )}
        {percent <= 70 && (
          <span className="fo-after" aria-hidden="true">
            변경 후
          </span>
        )}
        <i style={{ left: percent + "%" }} aria-hidden="true">
          <span>↔</span>
        </i>
        <input
          type="range"
          min="0"
          max="100"
          value={percent}
          aria-label="변경 전 사진이 보이는 비율"
          aria-valuetext={percent + "%"}
          onChange={(e) => move(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div className="fo-split-labels">
        {[100, 50, 0].map((n, i) => (
          <button type="button" key={n} aria-pressed={percent === n} onClick={() => move(n)}>
            {["변경 전", "비교", "변경 후"][i]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function OfferLink({
  anchor,
  title,
  action,
  onPick,
}: {
  anchor: string;
  title: string;
  action: string;
  onPick: (title: string) => void;
}) {
  return (
    <a
      className="fo-request"
      href={"#" + anchor}
      onClick={() => onPick(title)}
      aria-label={title + " · " + action}
    >
      {action}
      <ArrowUpRight size={16} aria-hidden="true" />
    </a>
  );
}
