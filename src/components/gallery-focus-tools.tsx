import { ChevronDown, Minus, Plus } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import type { SitePart } from "@/lib/page-model";
import { galleryFocus, type GalleryStyle } from "@/lib/gallery-focus";
import type { ChangeSite } from "./site-builder";
import "./gallery-focus.css";

export function GalleryFocusTools({
  view,
  part,
  change,
}: {
  view: SiteContent;
  part: SitePart;
  change: ChangeSite;
}) {
  const total = view.projects.length;
  const { enabled, count, style, preferred } = galleryFocus(view, part);
  const active = enabled && (count || !total) ? style : "grid";
  const flowers = view.experience === "florist" || style === "petals";
  function choose(mode: GalleryStyle | "grid") {
    if (active === mode) return;
    change((old) => {
      if (mode === "grid") return { ...old, featureGallery: false };
      return { ...old, featureGallery: true, featureGalleryStyle: mode };
    });
  }
  function resize(size: number) {
    if (size < 1 || size > total) return;
    change((old) => ({ ...old, featureGalleryCount: size }));
  }
  const name = style === "petals" ? "꽃 선물" : "코스";
  return (
    <div className="gallery-focus-tools">
      <div className="gallery-modes" role="group" aria-label="사진 표시 방식">
        <button type="button" aria-pressed={active === "grid"} onClick={() => choose("grid")}>
          일반
        </button>
        <button type="button" aria-pressed={active === "course"} onClick={() => choose("course")}>
          {flowers ? "코스" : "코스로 보여주기"}
        </button>
        {flowers && (
          <button type="button" aria-pressed={active === "petals"} onClick={() => choose("petals")}>
            꽃 선물
          </button>
        )}
      </div>
      {active !== "grid" && (
        <>
          {count > 0 && (
            <div className="gallery-count">
              <span>앞에서부터</span>
              <div>
                <button
                  type="button"
                  aria-label={name + " 사진 한 장 줄이기"}
                  disabled={count === 1}
                  onClick={() => resize(count - 1)}
                >
                  <Minus size={16} />
                </button>
                <label>
                  <select
                    aria-label={name + " 사진 수"}
                    value={count}
                    onChange={(e) => resize(Number(e.currentTarget.value))}
                  >
                    {Array.from({ length: total }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1}장
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden size={14} />
                </label>
                <button
                  type="button"
                  aria-label={name + " 사진 한 장 늘리기"}
                  disabled={count === total}
                  onClick={() => resize(count + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          )}
          <p role="status">
            {!total
              ? "사진을 추가하면 " + name + "에 넣을 장수를 정할 수 있어요."
              : count < total
                ? "나머지 " + (total - count) + "장은 아래에 따로 보여요."
                : preferred > total
                  ? "현재 " + total + "장 모두 표시해요. 사진을 더 넣으면 앞 " + preferred + "장까지 보여요."
                  : "사진 " + total + "장 모두 " + name + "에 넣었어요."}
          </p>
        </>
      )}
    </div>
  );
}
