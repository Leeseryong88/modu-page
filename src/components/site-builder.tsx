import { useState } from "react";
import { SectionPageField } from "./section-page-field";
import {
  ArrowUp,
  ArrowDown,
  GripVertical,
  ImagePlus,
  Ellipsis,
  Copy,
  Trash2,
  Plus,
  Check,
  PanelTop,
  Pencil,
  PanelsTopLeft,
} from "lucide-react";
import {
  applyStudioDesign,
  studioDesigns,
  hasContent,
  isBlock,
  kindFor,
  labelFor,
  labels,
  navigationFor,
  pageFor,
  sectionPeers,
  repeatable,
  sectionOrder,
  type Navigation,
  type SectionId,
  type SitePart,
  type Repeatable,
} from "@/lib/site-structure";
import { moveSection, removeSection, toggleSection } from "@/lib/section-edit";
import { COLORS } from "@/lib/brand";
import { starters } from "@/lib/starter";
import { mediaUrl } from "@/lib/media";
import { ProfileCover } from "./profile-cover";
import { PhotoColor } from "./photo-color";
import "./showcase-editor.css";
import type { SiteContent } from "@/lib/schema";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export type ChangeSite = (update: (c: SiteContent) => SiteContent) => void;
export type Design = (typeof studioDesigns)[number];
export type SectionTools = {
  add: (after: SitePart) => void;
  duplicate: (id: SectionId) => void;
  part: SitePart;
};
export type DesignTools = {
  candidate?: Design;
  compare: (d?: Design) => void;
  apply: () => void;
};

export function SiteBuilder({
  content: c,
  disabled,
  change,
  jump,
  choose,
  tools,
}: {
  content: SiteContent;
  disabled: boolean;
  change: ChangeSite;
  jump: (id: SitePart) => void;
  choose: (id: SitePart) => void;
  tools: SectionTools;
}) {
  const nav = navigationFor(c);
  const order = sectionOrder(c);
  const tabs = nav.mode === "tabs";
  const menuKey = tabs ? "pageHidden" : "menuHidden";
  const off = nav[menuKey] ?? [];
  const visible = order.filter(id => !nav.hidden.includes(id) &&
    (hasContent(c,id) || isBlock(id) || nav.included?.includes(id) || id==="contact"));
  const roots = order.filter(id => pageFor(c,id,visible) === id);
  const pages = roots.filter(id=>visible.includes(id));
  function siblings(id:SectionId) {
    return sectionPeers(c,id,order,visible);
  }
  const [expanded, expand] = useState<SectionId>();
  const [dragging, drag] = useState<SectionId>();
  const [over, setOver] = useState<SectionId>();
  const [status, setStatus] = useState("");
  function patch(settings: Partial<Navigation>) {
    change((old) => ({ ...old, navigation: { ...navigationFor(old), ...settings } }));
  }
  function move(id: SectionId, to: number) {
    if (to < 0 || to >= order.length || order[to] === id) return;
    if (!siblings(id).includes(order[to])) {
      setStatus("다른 페이지로 옮길 때는 영역 설정에서 표시할 페이지를 선택하세요.");
      return;
    }
    change((old) => moveSection(old, id, to));
    if (!nav.hidden.includes(id)) choose(id);
    setStatus(labelFor(c, id) + " 영역을 " + (siblings(id).indexOf(order[to]) + 1) + "번째로 옮겼어요.");
    requestAnimationFrame(() =>
      document.getElementById("arrange-" + id)?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <fieldset disabled={disabled} className="structure-panel">
      <legend className="sr-only">페이지 구성</legend>
      <div className="reading-mode" role="group" aria-label="방문자가 보는 방식">
        <button type="button" aria-pressed={nav.mode === "scroll"}
          onClick={() => patch({ mode: "scroll" })}>한 페이지로</button>
        <button type="button" aria-pressed={nav.mode === "tabs"}
          onClick={() => patch({ mode: "tabs" })}>메뉴별 페이지</button>
      </div>
      <p>
        {nav.mode === "tabs"
          ? "선택한 메뉴에 연결된 페이지가 열려요. 영역 설정에서 같은 페이지에 묶거나 다시 나눌 수 있어요."
          : "내용이 있는 영역을 한 페이지에 이어 보여요. 끌거나 화살표로 순서를 바꿔 보세요."}
      </p>
      {nav.mode === "tabs" && !!nav.menuHidden?.length && (
        <p>메뉴 표시 여부는 한 페이지와 여러 페이지에서 각각 설정할 수 있어요.</p>
      )}
      <button className="struct-home" onClick={() => jump("hero")}>
        <PanelTop />첫 화면 · 표지
        <Pencil />
      </button>
      <div className="structure-list">
        {order.map((id, i) => {
          const page = pageFor(c, id, visible);
          const peers = siblings(id);
          const position = peers.indexOf(id);
          const before = peers[position-1];
          const after = peers[position+1];
          const hidden = nav.hidden.includes(id);
          const empty = !hasContent(c, id);
          const title = labelFor(c, id);
          const kind = kindFor(c, id);
          const more = expanded === id;
          return (
            <div
              key={id}
              id={"arrange-" + id}
              className="struct-row"
              data-active={tools.part === id}
              data-hidden={hidden}
              data-over={over === id}
              onDragOver={(e) => {
                if (dragging) {
                  e.preventDefault();
                  setOver(id);
                }
              }}
              onDrop={(e) => {
                if (dragging) {
                  e.preventDefault();
                  move(dragging, i);
                }
                drag(undefined);
                setOver(undefined);
              }}
            >
              <div
                className="struct-line"
                onKeyDown={(e) => {
                  if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
                  e.preventDefault();
                  const target = e.key === "ArrowUp" ? before : after;
                  if (target) move(id, order.indexOf(target));
                }}
              >
                <span
                  className="grip"
                  title="끌어서 순서 바꾸기"
                  draggable={!disabled}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/x-modu-section", id);
                    e.dataTransfer.effectAllowed = "move";
                    drag(id);
                  }}
                  onDragEnd={() => {
                    drag(undefined);
                    setOver(undefined);
                  }}
                >
                  <GripVertical />
                </span>
                <label>
                  <input
                    type="checkbox"
                    aria-label={title + " 영역 표시"}
                    checked={!hidden && !empty}
                    onChange={() => {
                      if (hidden || !empty) change((old) => toggleSection(old, id));
                      if (empty) jump(id);
                      else if (hidden) choose(id);
                    }}
                  />
                </label>
                <button className="struct-name" onClick={() => jump(id)}>
                  <strong>{title}</strong>
                  {(hidden || empty || page !== id || off.includes(id)) && (
                    <small>{hidden ? "숨김" : empty ? "내용 추가" : page !== id ? labelFor(c,page)+" 페이지" : "메뉴에서만 숨김"}</small>
                  )}
                </button>
                <button disabled={!before} aria-label={title + " 위로"} onClick={() => move(id, order.indexOf(before))}>
                  <ArrowUp />
                </button>
                <button
                  disabled={!after}
                  aria-label={title + " 아래로"}
                  onClick={() => move(id, order.indexOf(after))}
                >
                  <ArrowDown />
                </button>
                <button
                  aria-label={title + " 설정"}
                  aria-expanded={more}
                  onClick={() => expand(more ? undefined : id)}
                >
                  <Ellipsis />
                </button>
              </div>
              {more && (
                <div className="struct-settings">
                  <label className="cp-field">
                    <span>메뉴 이름</span>
                    <input
                      aria-label={title + " 메뉴 이름"}
                      maxLength={12}
                      placeholder={labels[kind as keyof typeof labels]}
                      value={nav.names[id] ?? ""}
                      onChange={(e) => patch({ names: { ...nav.names, [id]: e.target.value } })}
                    />
                  </label>
                  {tabs && <SectionPageField content={c} id={id} page={page} roots={pages} change={change}/>}
                  {page===id && (
                    <label className="cp-check">
                      <input
                        type="checkbox"
                        checked={!off.includes(id)}
                        onChange={() =>
                          patch({ [menuKey]: off.includes(id) ? off.filter((k) => k !== id) : [...off, id] })
                        }
                      />
                      상단 메뉴에도 표시
                    </label>
                  )}
                  <div>
                    {repeatable.some((k) => k === kind) && (
                      <button onClick={() => tools.duplicate(id)}>
                        <Copy />
                        복제
                      </button>
                    )}
                    <button onClick={() => tools.add(id)}>
                      <Plus />
                      아래에 추가
                    </button>
                    {(isBlock(id) || (kind !== "contact" && kind !== "schedule" && !empty)) && (
                      <button
                        onClick={() => {
                          if (
                            !window.confirm(
                              "‘" + title + "’ 내용을 초안에서 삭제할까요? 실행 취소로 되돌릴 수 있어요.",
                            )
                          )
                            return;
                          change((old) => removeSection(old, id));
                          expand(undefined);
                          setStatus(title + " 영역을 삭제했어요.");
                        }}
                      >
                        <Trash2 />
                        삭제
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button className="cp-add" onClick={() => tools.add(order.at(-1) ?? "hero")}>
        <Plus size={17} />
        {nav.mode === "tabs" ? "페이지 추가" : "영역 추가"}
      </button>
      <span className="sr-only" role="status">
        {status}
      </span>
    </fieldset>
  );
}

export function AddSectionDialog({
  pages = false,
  onAdd,
  onClose,
}: {
  pages?: boolean;
  onAdd: (kind: Repeatable) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="add-section-dialog">
        <DialogTitle>어떤 내용을 더할까요?</DialogTitle>
        <DialogDescription>
          {pages ? "메뉴에 새 페이지를 더해요. 내용을 채운 뒤 메뉴 이름을 바꿔 보세요." : "선택한 위치에 새 영역을 만들어요. 이름과 배치는 언제든 바꿀 수 있어요."}
        </DialogDescription>
        <div>
          {repeatable.map((kind) => (
            <button key={kind} onClick={() => onAdd(kind)}>
              <LayoutSketch
                name={
                  {
                    about: "left",
                    services: "cards",
                    projects: "tiles",
                    career: "rows",
                    faq: "rows",
                    reviews: "spotlight",
                  }[kind]
                }
              />
              {kind === "about"
                ? "사진과 글"
                : kind === "projects"
                  ? "사진 갤러리"
                  : kind === "services"
                    ? "서비스 · 요금"
                    : labels[kind]}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CanvasTools({
  id,
  c,
  edit,
  editCover,
  layout,
  add,
  move,
  disabled,
}: {
  id: SitePart;
  c: SiteContent;
  edit: () => void;
  editCover: () => void;
  layout: () => void;
  add: () => void;
  move: (to: number) => void;
  disabled: boolean;
}) {
  const order = sectionOrder(c);
  const shown = order.filter((k) => hasContent(c, k) && !c.navigation?.hidden.includes(k));
  const visible = id === "hero" ? shown : sectionPeers(c,id,shown);
  const index = id === "hero" ? -1 : visible.indexOf(id);
  const title = labelFor(c, id);
  return (
    <>
      <div className="canvas-tools">
        <button disabled={disabled} onClick={edit} aria-label={title + " 편집"}>
          <Pencil />
          <span>{title}</span> 편집
        </button>
        {id === "hero" && (
          <button type="button" disabled={disabled} onClick={editCover}
            aria-label={c.hero ? "표지 사진 바꾸기" : "표지 사진 넣기"}>
            <ImagePlus />사진
          </button>
        )}
        <button disabled={disabled} onClick={layout} aria-label={title + " 배치 바꾸기"}>
          <PanelsTopLeft />{id === "hero" || kindFor(c, id) in layouts ? "배치" : "배경"}
        </button>
        {index >= 0 && (
          <>
            <button
              disabled={disabled || !index}
              aria-label={title + " 영역 위로 이동"}
              onClick={() => move(order.indexOf(visible[index - 1]))}
            >
              <ArrowUp />
            </button>
            <button
              disabled={disabled || index === visible.length - 1}
              aria-label={title + " 영역 아래로 이동"}
              onClick={() => move(order.indexOf(visible[index + 1]))}
            >
              <ArrowDown />
            </button>
          </>
        )}
      </div>
      <button
        className="canvas-insert"
        disabled={disabled}
        aria-label={title + " 아래에 영역 추가"}
        onClick={add}
      >
        <Plus />
      </button>
    </>
  );
}

export function DesignPresets({
  content: c,
  change,
  choose,
  ownerId,
  design,
}: {
  content: SiteContent;
  change: ChangeSite;
  choose: (key: SitePart) => void;
  ownerId: string;
  design: DesignTools;
}) {
  const nav = navigationFor(c);
  return (
    <div className="look-picker">
      <p>내 글과 사진으로 비교하고 마음에 들면 적용하세요.</p>
      {design.candidate && (
        <div className="compare-actions">
          <button onClick={() => design.compare()}>취소</button>
          <button onClick={design.apply}>{design.candidate.name} 적용</button>
        </div>
      )}
      {studioDesigns.map((d, i) => {
        const sample = starters[i].example;
        const chosen = d.id === (design.candidate?.id ?? c.layout.top);
        return (
          <button
            key={d.id}
            aria-label={d.name + " 디자인"}
            className="look-card"
            aria-pressed={chosen}
            onClick={() => design.compare(d)}
          >
            <ProfileCover
              content={applyStudioDesign(c.hero || c.textCover ? c : sample.content, d)}
              src={c.hero ? mediaUrl(ownerId, c.hero) + "?size=thumb" : c.textCover ? undefined : sample.hero}
            />
            <span>
              <b>{d.name}</b>
              {chosen && <Check size={17} />}
            </span>
          </button>
        );
      })}
      <fieldset className="design-options" disabled={!!design.candidate}>
        <label className="cp-field">
          <span>제목 글꼴</span>
          <select
            value={c.typography ?? "default"}
            onChange={(e) => {
              const typography = e.target.value as SiteContent["typography"];
              change((o) => ({ ...o, typography }));
              choose("hero");
            }}
          >
            <option value="default">디자인 기본</option>
            <option value="sans">고딕</option>
            <option value="serif">명조</option>
          </select>
        </label>
        <h3>강조 색상</h3>
        {c.hero && (
          <PhotoColor
            key={c.hero.id}
            photo={c.hero}
            current={c.color}
            ownerId={ownerId}
            apply={(color) => {
              change((o) => ({ ...o, color }));
              choose(nav.order.find((k) => !nav.hidden.includes(k) && hasContent(c, k)) ?? "hero");
            }}
          />
        )}
        <div className="look-swatches">
          {Object.entries(COLORS).map(([color, swatch]) => (
            <button
              key={color}
              aria-label={swatch.name}
              title={swatch.name}
              aria-pressed={c.color === color}
              style={{ background: swatch.value }}
              onClick={() => {
                change((o) => ({ ...o, color: color as SiteContent["color"] }));
                choose(nav.order.find((k) => !nav.hidden.includes(k) && hasContent(c, k)) ?? "hero");
              }}
            >
              {c.color === color && <Check size={17} />}
            </button>
          ))}
        </div>
        <label className="cp-check">
          <input
            type="checkbox"
            checked={!!c.illustrate}
            onChange={() => {
              change((o) => ({ ...o, illustrate: !o.illustrate }));
              choose(
                nav.order.find((k) => k !== "projects" && !nav.hidden.includes(k) && hasContent(c, k)) ??
                  "hero",
              );
            }}
          />
          갤러리 사진을 소개와 활동에도 활용
        </label>
        <label className="cp-check">
          <input
            type="checkbox"
            checked={!!c.subtleMotion}
            onChange={() => change((o) => ({ ...o, subtleMotion: !o.subtleMotion }))}
          />
          스크롤할 때 글과 사진을 부드럽게 표시
        </label>
      </fieldset>
    </div>
  );
}

const layouts = {
  about: [
    ["left", "사진 왼쪽"],
    ["right", "사진 오른쪽"],
    ["center", "가운데"],
    ["backdrop", "사진 배경"],
    ["vertical", "세로형"],
    ["text", "글 중심"],
  ],
  projects: [
    ["classic", "대표작 강조"],
    ["tiles", "격자"],
    ["masonry", "원본 비율"],
    ["feature", "큰 사진"],
    ["strip", "옆으로 넘기기"],
    ["journal", "매거진"],
  ],
  services: [
    ["auto", "자동"],
    ["cards", "카드"],
    ["rows", "목록"],
  ],
  reviews: [
    ["cards", "한눈에"],
    ["spotlight", "하나씩"],
  ],
} as const;

function LayoutSketch({ name }: { name: string }) {
  return (
    <span className={"layout-sketch sketch-" + name} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function SectionLayout({
  expanded = false,
  part,
  id,
  c,
  change,
  global,
}: {
  expanded?: boolean;
  part: SitePart;
  id: SitePart;
  c: SiteContent;
  change: ChangeSite;
  global: ChangeSite;
}) {
  if (part === "hero") return null;
  const kind = part as keyof typeof layouts;
  const options = layouts[kind];
  const field = (
    { about: "aboutLayout", projects: "gallery", services: "serviceLayout", reviews: "reviewLayout" } as const
  )[kind];
  return (
    <details className="section-layout" open={expanded || undefined}>
      <summary>{options ? "배치와 배경" : "영역 배경"}</summary>
      {options && (
        <div className="layout-options">
          {options.map(([value, name]) => (
            <button
              key={value}
              aria-pressed={(c[field] ?? options[0][0]) === value}
              onClick={() => change((old) => ({ ...old, [field]: value }))}
            >
              <LayoutSketch name={value} />
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="surface-options">
        {(
          [
            ["", "기본"],
            ["paper", "흰색"],
            ["soft", "연한 색"],
            ["ink", "어두운 색"],
          ] as const
        ).map(([value, name]) => (
          <button
            key={name}
            aria-pressed={(c.surfaces?.[id] ?? "") === value}
            onClick={() =>
              global((old) => {
                const surfaces = { ...old.surfaces };
                if (value) surfaces[id] = value;
                else delete surfaces[id];
                return { ...old, surfaces };
              })
            }
          >
            {name}
          </button>
        ))}
      </div>
    </details>
  );
}
