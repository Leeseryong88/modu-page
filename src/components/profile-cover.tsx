import { ArrowUpRight, ArrowDown } from "lucide-react";
import { imageStyle } from "@/lib/image-layout";
import { coverSizes } from "@/lib/media";
import { defaultCoverAction, labelFor, sectionsFor } from "@/lib/page-model";
import { safeHttpUrl } from "@/lib/http-url";
import { type SiteContent } from "@/lib/schema";
import type { LiveEditing } from "./business-template";

export function hasProfileCover(c: SiteContent) {
  return ["cinema", "ocean", "studio", "motion", "press", "bloom", "archive", "noir"].includes(c.layout.top);
}
export function initialsFor(name: string, edition?: number) {
  if (edition === 2 && /[가-힣]/.test(name)) return name.trim();
  if (/^[가-힣]{1,5}$/.test(name.trim())) return name.trim();
  return (
    (name
      .trim()
      .split(/\s+/)
      .map((word) => Array.from(word)[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "M") + "."
  );
}

type ActionProps = {
  content: SiteContent;
  anchor?: (id: string) => string;
  onExternal?: (url: string) => void;
  editAction?: (index: number) => void;
};

export function CoverActions({ content: c, anchor, onExternal, editAction }: ActionProps) {
  const menu = sectionsFor(c, false);
  const buttons = c.actions?.map(({ target, label, url }, i) => {
    const external = target === "external";
    if (
      !editAction &&
      (!label.trim() ||
        (external ? !url || !/^https:\/\//i.test(url) || !safeHttpUrl(url) : !menu.includes(target)))
    )
      return null;
    const text = (
      <>
        {label || "버튼 이름"} <ArrowUpRight />
      </>
    );
    if (!anchor) return <span key={i}>{text}</span>;
    if (editAction)
      return (
        <button type="button" data-path={`actions.${i}.label`} key={i} onClick={() => editAction(i)}>
          {text}
        </button>
      );
    if (external)
      return onExternal ? (
        <button type="button" key={i} onClick={() => onExternal(url!)}>
          {text}
        </button>
      ) : (
        <a key={i} href={url} target="_blank" rel="noopener noreferrer">
          {text}
        </a>
      );
    return (
      <a key={i} href={"#" + anchor(target)}>
        {text}
      </a>
    );
  });
  if (buttons?.some(Boolean)) return <div className="pc-more">{buttons}</div>;
  const suggested = defaultCoverAction(c);
  if (!suggested) return null;
  const fallback = (
    <>
      {suggested.label} <ArrowUpRight />
    </>
  );
  return (
    <div className="pc-more">
      {editAction ? (
        <button onClick={() => editAction(-1)}>{fallback}</button>
      ) : anchor ? (
        <a href={"#" + anchor(suggested.target)}>{fallback}</a>
      ) : (
        <span>{fallback}</span>
      )}
    </div>
  );
}

export function ProfileCover({
  content: c,
  src,
  srcSet,
  lazy,
  anchor,
  priority = false,
  editing = false,
  inline,
  editAction,
  onExternal,
}: ActionProps & {
  src?: string;
  srcSet?: string;
  lazy?: boolean;
  priority?: boolean;
  editing?: boolean;
  inline?: LiveEditing["inline"];
}) {
  const menu = sectionsFor(c, false).map((id) => ({ id, label: labelFor(c, id) }));
  const first = menu[0];
  const length = c.name.replace(/[^\x00-\x7F]/g, "xx").length;
  const Heading = anchor ? "h1" : "strong";
  return (
    <div
      data-edition={c.designVersion}
      data-type={c.typography}
      data-photo={!!src}
      className={`profile-cover pc-${c.layout.top} ${anchor ? "pc-live" : "pc-sample"}`}
    >
      <div className="pc-frame">
        {src && c.hero && (
          <div className="pc-visual" data-path="hero" data-picture="hero">
            <img
              className="pc-image"
              loading={lazy && !priority ? "lazy" : undefined}
              src={src}
              srcSet={srcSet}
              sizes={srcSet ? coverSizes(c) : undefined}
              width={c.hero.width}
              height={c.hero.height}
              alt=""
              fetchPriority={priority ? "high" : "auto"}
              draggable={false}
              style={c.hero.crop || c.heroPosition !== "center" ? imageStyle(c.hero, c.heroPosition) : undefined}
            />
          </div>
        )}
        {!anchor && (
          <div className="pc-top">
            <div className="pc-monogram">{initialsFor(c.name, c.designVersion)}</div>
            <div className="pc-menu">
              {menu.map((item) => (
                <span key={item.id}>{item.label}</span>
              ))}
            </div>
          </div>
        )}
        <div className="pc-copy">
          <div className="pc-role" data-path="specialty">
            {inline?.path === "specialty" ? inline.editor : c.specialty ||
              ((c.industry !== "기타" || !c.designVersion) && c.industry) ||
              (editing && "직업 · 전문 분야")}
          </div>
          <Heading
            data-path="name"
            className={`pc-name ${length > 14 ? (c.designVersion && !/\s/.test(c.name.trim()) ? "pc-long pc-packed" : "pc-long") : length > 9 ? "pc-medium" : ""}`}
          >
            {inline?.path === "name" ? inline.editor : c.name || "나의 이름"}
          </Heading>
          <div className="pc-tagline" data-path="tagline">
            {inline?.path === "tagline" ? inline.editor : c.tagline || (editing && "어떤 일을 하는지 한 문장으로 소개해 보세요.")}
          </div>
          <CoverActions content={c} anchor={anchor} editAction={editAction} onExternal={onExternal} />
        </div>
        {first &&
          (anchor ? (
            <a className="pc-scroll" aria-label="다음 섹션으로 이동" href={"#" + anchor(first.id)}>
              <ArrowDown />
            </a>
          ) : (
            <span className="pc-scroll">
              <ArrowDown />
            </span>
          ))}
      </div>
    </div>
  );
}
