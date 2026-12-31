import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ImagePlus, Menu, PanelsTopLeft, Pencil, Trash2 } from "lucide-react";
import { IMAGE_DRAG_TYPE } from "@/lib/image-layout";
import { mediaUrl } from "@/lib/media";
import { MENU_FOLD_AT, type SectionId } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";
import type { MenuGuide } from "./business-template";

type Lines = {
  logo: number;
  menus: number[];
  folded: boolean;
  logoEnd: number;
  menuEnd: number;
  top: number;
  side: number;
};

function GuideLines({ logo, menus, logoEnd, menuEnd, top, side }: Lines) {
  const first = menus[0] ?? menuEnd;
  const last = menus[menus.length - 1] ?? menuEnd;
  const mid = (first + last) / 2;
  const joint = Math.abs(mid - menuEnd) < 12 ? mid : menuEnd;
  const branch = Math.round(top * 0.33);
  const turn = Math.round(top * 0.62);
  return (
    <svg className="gm-lines" aria-hidden="true">
      <path d={`M${logo} 5 V${turn} H${logoEnd} V${top}`} />
      <circle cx={logo} cy={5} r={3.5} />
      {menus.length > 0 && (
        <>
          {menus.map((x, i) => (
            <g key={i}>
              <path d={`M${x} 5 V${branch}`} />
              <circle cx={x} cy={5} r={3.5} />
            </g>
          ))}
          <path d={`M${first} ${branch} H${last} M${mid} ${branch} V${turn} H${joint} V${side || top}${side ? " h-12" : ""}`} />
        </>
      )}
    </svg>
  );
}

export function SiteIdentity({
  canvas,
  guide: { items, characters },
  image,
  owner,
  drawer,
  disabled,
  dropLogo,
  remove,
  rename,
  names,
  changeName,
  editing,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  guide: MenuGuide;
  image: SiteContent["logo"];
  owner: string;
  drawer: boolean;
  disabled: boolean;
  dropLogo: (id: string) => void;
  remove: () => void;
  rename: (id: SectionId) => void;
  names: Partial<Record<SectionId, string>> | undefined;
  changeName: (id: SectionId, value: string) => void;
  editing?: string;
}) {
  const [typing, setTyping] = useState<SectionId>();
  const guide = useRef<HTMLDivElement>(null);
  const logoCard = useRef<HTMLElement>(null);
  const menuCard = useRef<HTMLElement>(null);
  const [lines, setLines] = useState<Lines>();
  useLayoutEffect(() => {
    const bar = canvas.current?.querySelector(".fo-header");
    const box = guide.current;
    const left = logoCard.current;
    const right = menuCard.current;
    const brand = bar?.querySelector(".fo-brand");
    if (!bar || !box || !left || !right || !brand) return;
    const toggle = bar.querySelector(".fo-toggle");
    const links = Array.from(bar.querySelectorAll("nav [data-menu]"));
    // The simulated site is zoomed independently of the editor. Measure both
    // in viewport coordinates, including the actual responsive menu button.
    const measure = () => {
      const frame = box.getBoundingClientRect();
      const center = (el: Element) => {
        const rect = el.getBoundingClientRect();
        return Math.round(rect.left + rect.width / 2 - frame.left);
      };
      const a = left.getBoundingClientRect();
      const b = right.getBoundingClientRect();
      const stacked = b.top > a.top;
      const folded = !!toggle?.getBoundingClientRect().width;
      setLines({
        logo: center(brand),
        menus: folded && toggle ? [center(toggle)] : links.map(center),
        folded,
        logoEnd: center(left),
        menuEnd: stacked ? b.right - frame.left + 12 : center(right),
        top: a.top - frame.top,
        side: stacked ? b.top - frame.top + 30 : 0,
      });
    };
    const observer = new ResizeObserver(measure);
    for (const el of [box, left, right, bar, brand, toggle, ...links]) {
      if (el) observer.observe(el);
    }
    measure();
    return () => observer.disconnect();
  }, [canvas, items]);

  const overview = drawer ? "‘편집구역 선택’" : "왼쪽 전체 미리보기";
  return (
    <div className="slide-menu-form" ref={guide}>
      {lines && <GuideLines {...lines} />}
      <section className="gm-card gm-logo" ref={logoCard}>
        <h2>로고</h2>
        <p>선택한 이미지가 왼쪽 위에 로고로 표시돼요.</p>
        <button
          type="button"
          disabled={disabled}
          className="gm-pick"
          data-picture="logo"
          onDragOver={(e) => {
            if (!disabled && e.dataTransfer.types.includes(IMAGE_DRAG_TYPE)) e.preventDefault();
          }}
          onDrop={(e) => {
            // The canvas handles clicks and local files for all data-picture targets.
            const id = e.dataTransfer.getData(IMAGE_DRAG_TYPE);
            if (!id || disabled) return;
            e.preventDefault();
            dropLogo(id);
          }}
        >
          {image ? <img alt="" src={mediaUrl(owner, image, undefined, "thumb")} /> : <ImagePlus size={26} />}
          로고 {image ? "교체" : "추가"}
          {!drawer && <span>또는 여기에 이미지를 놓으세요</span>}
        </button>
        {image ? (
          <button type="button" className="gm-remove" disabled={disabled} onClick={remove}>
            <Trash2 size={15} /> 로고 삭제
          </button>
        ) : (
          <p className="gm-note">로고가 없으면 홈페이지 이름이나 이니셜이 표시돼요.</p>
        )}
      </section>
      <section className="gm-card gm-menu" ref={menuCard}>
        <h2>메뉴 이름</h2>
        {items.length ? (
          <>
            <p>메뉴 이름을 눌러 수정하세요. {overview}의 슬라이드 이름도 함께 바뀌어요.</p>
            <div className="gm-labels">
              {items.map(({ id, label }) => {
                // Keep the raw value while typing, including spaces and an empty field.
                const value = typing === id ? names?.[id] ?? label : label;
                return (
                  <div className="gm-label" key={id} data-editing={editing === id || undefined}>
                    <span className="gm-text" data-value={value}>
                      <input
                        aria-label={label + " 메뉴 이름 수정"}
                        data-field={"menu." + id}
                        disabled={disabled}
                        maxLength={12}
                        value={value}
                        onMouseDown={(e) => {
                          // Keep the caret placed by the first press instead of selecting a word.
                          if (e.detail === 2) e.preventDefault();
                        }}
                        onChange={(e) => {
                          setTyping(id);
                          changeName(id, e.target.value);
                        }}
                        onBlur={() => setTyping(undefined)}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
                          e.preventDefault();
                          e.stopPropagation();
                          e.currentTarget.blur();
                        }}
                      />
                    </span>
                    <button type="button" disabled={disabled} aria-label={label + " 슬라이드 설정"} onClick={() => rename(id)}>
                      <Pencil size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="gm-note">{overview}에서 끌어 순서를 바꾸세요.</p>
            <div className="gm-display">
              <div role="status">
                {lines?.folded ? <Menu size={18} /> : <PanelsTopLeft size={18} />}
                <strong>{lines?.folded ? "햄버거 메뉴" : "펼친 메뉴"}</strong>
                <span>메뉴 {items.length}개 · 총 {characters}자</span>
              </div>
              <p>
                메뉴 {MENU_FOLD_AT.items}개 이상, 이름 합계 {MENU_FOLD_AT.characters}자 이상, 화면 너비 800px 이하
                중 하나만 해당해도 햄버거 메뉴로 접혀요.
              </p>
            </div>
          </>
        ) : (
          <p>표시할 메뉴가 없어요. {overview}에서 슬라이드 옆 연필을 누르고 ‘메뉴 표시’를 선택하세요.</p>
        )}
      </section>
    </div>
  );
}
