import { ArrowUpRight, ArrowDown } from "lucide-react";
import { imageStyle } from "@/lib/image-layout";
import { artSource } from "@/lib/cover-art";
import { coverSizes, pressPhotoRatio } from "@/lib/media";
import { defaultCoverAction, labelFor, sectionsFor } from "@/lib/page-model";
import { safeHttpUrl } from "@/lib/http-url";
import { type SiteContent } from "@/lib/schema";
import type { LiveEditing } from "./business-template";

function BrandTitle({ name }: { name: string }) {
  // Keep short separators together with their neighbours so a middle dot
  // never starts a new line by itself. The saved text is not modified.
  // Protect familiar multi-syllable terms inside an unspaced Korean name.
  // Other text still wraps naturally even when the whole name is one word.
  const pieces = name.split(/(\S+\s+[·•|&/]\s+\S+|(?:오프라인|온라인|스튜디오|프로젝트|포트폴리오|디자인|컨설팅|네트워크|커뮤니티|아카데미|미디어|갤러리|스토어|센터|연구소|사무소|협동조합|주식회사)(?:과|와|은|는)?)/u);
  return <>{pieces.map((piece, i) => i % 2 && piece.length <= 14
    ? <span className="pc-title-group" key={i}>{piece}</span> : piece)}</>;
}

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
      .map((word) => edition === 2 ? word.match(/[\p{L}\p{N}]/u)?.[0] : Array.from(word)[0])
      .filter(Boolean)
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
  markActions?: boolean;
};

export function CoverActions({ content: c, anchor, onExternal, editAction, markActions }: ActionProps) {
  const menu = sectionsFor(c, false);
  const buttons = c.actions?.map(({ target, label, url }, i) => {
    const external = target === "external";
    // Keep field markers inside the editor and its sample location preview.
    const field = editAction || markActions ? `actions.${i}.label` : undefined;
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
        <button type="button" data-path={field} key={i} onClick={() => editAction(i)}>
          {text}
        </button>
      );
    if (external)
      return onExternal ? (
        <button type="button" key={i} data-path={field} onClick={() => onExternal(url!)}>
          {text}
        </button>
      ) : (
        <a key={i} href={url} target="_blank" rel="noopener noreferrer">
          {text}
        </a>
      );
    return (
      <a key={i} data-path={field} href={"#" + anchor(target)}>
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
  titlePath = "name",
  inline,
  editAction,
  onExternal,
  markActions,
}: ActionProps & {
  src?: string;
  srcSet?: string;
  lazy?: boolean;
  priority?: boolean;
  editing?: boolean;
  titlePath?: "name" | "heroTitle";
  inline?: LiveEditing["inline"];
}) {
  const menu = sectionsFor(c, false).map((id) => ({ id, label: labelFor(c, id) }));
  const first = menu[0];
  const title = c.heroTitle || c.name;
  const length = title.replace(/[^\x00-\x7F]/g, "xx").length;
  const Heading = anchor ? "h1" : "strong";
  const art = !c.hero && c.textCover && c.coverArt;
  return (
    <div
      data-edition={c.designVersion}
      data-type={c.typography}
      data-photo={!!((src && c.hero) || art)}
      data-art={art || undefined}
      data-title-units={c.designVersion === 2 && length >= 15 && length <= 18 ? "15-18" : undefined}
      data-fitted={c.coverArt && (!c.hero || c.hero.width / c.hero.height < 1.55) ? true : undefined}
      className={`profile-cover pc-${c.layout.top} ${anchor ? "pc-live" : "pc-sample"}`}
    >
      <div className="pc-frame">
        {art && (
          <div className="pc-visual pc-art" data-path="hero" data-picture={editing ? "hero" : undefined}>
            <img
              className="pc-image"
              src={artSource(art)}
              width={1200}
              height={900}
              loading={lazy && !priority ? "lazy" : undefined}
              fetchPriority={priority ? "high" : undefined}
              alt=""
              draggable={false}
            />
          </div>
        )}
        {src && c.hero && (
          <div className="pc-visual" data-path="hero" data-picture="hero"
            style={{ aspectRatio: pressPhotoRatio(c) }}>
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
            data-path={titlePath}
            className={`pc-name ${length > 14 ? (c.designVersion && !/\s/.test(title.trim()) ? "pc-long pc-packed" : "pc-long") : length > 9 ? "pc-medium" : ""}`}
          >
            {inline?.path === titlePath ? inline.editor : title && c.designVersion === 2 ? <BrandTitle name={title} /> : title || "나의 이름"}
          </Heading>
          <div className="pc-tagline" data-path="tagline">
            {(c.subtitle || inline?.path === "subtitle") && (
              <span className="pc-subtitle" data-path="subtitle">{inline?.path === "subtitle" ? inline.editor : c.subtitle}</span>
            )}
            {inline?.path === "tagline" ? inline.editor : c.tagline || (editing && "어떤 일을 하는지 한 문장으로 소개해 보세요.")}
          </div>
          <CoverActions content={c} anchor={anchor} editAction={editAction} onExternal={onExternal} markActions={markActions} />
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
