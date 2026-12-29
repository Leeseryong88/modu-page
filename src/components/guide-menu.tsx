"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  hasContent,
  isBlock,
  kindFor,
  labelFor,
  labels,
  navigationFor,
  pageFor,
  repeatable,
  sectionOrder,
  sectionPeers,
  type PageSection,
  type SectionId,
  type SitePart,
} from "@/lib/page-model";
import { assignPage, insertSection, moveSection, removeSection, toggleSection } from "@/lib/section-edit";
import { mediaUrl } from "@/lib/media";
import type { SiteContent } from "@/lib/schema";
import type { BadgeFor } from "./guide-panels";
import type { ChangeSite } from "./site-builder";
import { SectionPageField } from "./section-page-field";

const kinds = ["about", "services", "projects", "career", "reviews", "faq", "schedule", "contact"] as const;

export function GuideMenu({
  content: c,
  owner,
  change,
  logo,
  jump,
  focus,
  disabled,
  badge,
}: {
  badge: BadgeFor;
  content: SiteContent;
  owner: string;
  change: ChangeSite;
  logo: () => void;
  jump: (id: SitePart) => void;
  focus?: { id: SectionId | "name" };
  disabled: boolean;
}) {
  const nav = navigationFor(c);
  const tabs = nav.mode === "tabs";
  const order = sectionOrder(c);
  const included = (id: SectionId) =>
    isBlock(id) || hasContent(c, id) || nav.included?.includes(id) || id === "contact";
  const parts = order.filter((id) => !nav.hidden.includes(id) && included(id));
  const hidden = order.filter((id) => nav.hidden.includes(id) && included(id));
  const roots = parts.filter((id) => pageFor(c, id, parts) === id);
  const [expanded, expand] = useState<SectionId>();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<PageSection>("about");
  const [parent, setParent] = useState<SectionId>();
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<{ id: SectionId }>();
  const ref = useRef<HTMLFieldSetElement>(null);
  const menuKey = tabs ? "pageHidden" : "menuHidden";
  const off = nav[menuKey] ?? [];
  function focusMenu(request?: { id: SectionId | "name" }) {
    if (!request) return;
    const input = ref.current?.querySelector<HTMLInputElement>('[data-menu-input="' + request.id + '"]');
    if (!input) return;
    input.focus({ preventScroll: true });
    input.select();
    input.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  useLayoutEffect(() => focusMenu(focus), [focus]);
  useLayoutEffect(() => focusMenu(recent), [recent]);

  function patch(values: Partial<typeof nav>) {
    change((old) => ({ ...old, navigation: { ...navigationFor(old), ...values } }));
  }
  function move(id: SectionId, diff: number) {
    const siblings = sectionPeers(c, id, parts);
    const other = siblings[siblings.indexOf(id) + diff];
    if (!other) return;
    change((old) => moveSection(old, id, order.indexOf(other)));
  }
  function add() {
    try {
      let id: SectionId = kind;
      let next = c;
      if (parts.includes(kind) || hidden.includes(kind)) {
        if (kind === "schedule" || kind === "contact") return;
        const last = parts.filter((p) => p !== "contact").at(-1);
        const added = insertSection(c, kind, last ?? "hero");
        next = added.content;
        id = added.id;
      } else {
        const arranged = order.filter((p) => p !== kind);
        arranged.splice(kind === "contact" ? arranged.length : arranged.indexOf("contact"), 0, kind);
        next = {
          ...c,
          navigation: { ...nav, order: arranged, hidden: nav.hidden.filter((p) => p !== kind) },
        };
      }
      const menu = navigationFor(next);
      next = {
        ...next,
        navigation: {
          ...menu,
          names: { ...menu.names, [id]: name.trim() || labelFor(next, id) },
          included: [...new Set([...(menu.included ?? []), id])],
        },
      };
      if (tabs && parent) next = assignPage(next, id, parent);
      change(() => next);
      setRecent({ id });
      setName("");
      setParent(undefined);
      setAdding(false);
      expand(id);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <fieldset disabled={disabled} ref={ref} className="gm-form">
      <label className="cp-field">
        <span>
          홈페이지 이름 <small>필수</small>
          {badge("hero", "name", c.name)}
        </span>
        <input
          value={c.name}
          data-field="name"
          data-menu-input="name"
          maxLength={30}
          placeholder="상호 또는 이름"
          onChange={(e) => {
            const value = e.target.value;
            change((old) => ({ ...old, name: value }));
          }}
        />
      </label>
      <div className="gm-logo">
        <button type="button" onClick={logo}>
          {c.logo ? <img alt="" src={mediaUrl(owner, c.logo) + "?size=thumb"} /> : <ImagePlus size={18} />}
          로고 {c.logo ? "교체" : "추가"} <small>선택</small>
        </button>
        {c.logo && (
          <button aria-label="로고 삭제" onClick={() => change((old) => ({ ...old, logo: null }))}>
            <X size={17} />
          </button>
        )}
      </div>
      <strong>페이지 구성</strong>
      <div className="gm-mode" role="group" aria-label="페이지 구성">
        <button aria-pressed={!tabs} onClick={() => patch({ mode: "scroll" })}>
          한 페이지
        </button>
        <button aria-pressed={tabs} onClick={() => patch({ mode: "tabs" })}>
          여러 페이지
        </button>
      </div>
      <p>
        {tabs
          ? "메뉴마다 페이지가 열려요. 아래 설정에서 여러 영역을 한 페이지에 묶어보세요."
          : "메뉴를 누르면 연결된 영역으로 내려가요. 메뉴 이름과 본문 제목은 따로 바꿀 수 있어요."}
      </p>
      <strong>상단 메뉴</strong>
      <ol>
        {parts.map((id, i) => {
          const page = pageFor(c, id, parts);
          const child = page !== id;
          const siblings = sectionPeers(c, id, parts);
          const open = expanded === id;
          const kind = kindFor(c, id) as PageSection;
          return (
            <li key={id} data-nested={child} data-open={open}>
              <div className="gm-name">
                <span>{child ? "↳" : String(i + 1).padStart(2, "0")}</span>
                <input
                  aria-label={i + 1 + "번째 메뉴 이름"}
                  maxLength={12}
                  data-menu-input={id}
                  data-field={"menu." + id}
                  value={nav.names[id] ?? labels[kind]}
                  placeholder={labels[kind]}
                  onChange={(e) => patch({ names: { ...nav.names, [id]: e.target.value } })}
                />
                {!child && (
                  <button
                    type="button"
                    aria-label={labelFor(c, id) + (off.includes(id) ? " 메뉴 표시" : " 메뉴 숨기기")}
                    title={off.includes(id) ? "메뉴에 표시" : "메뉴에서만 숨기기"}
                    onClick={() =>
                      patch({ [menuKey]: off.includes(id) ? off.filter((k) => k !== id) : [...off, id] })
                    }
                  >
                    {off.includes(id) ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={labelFor(c, id) + " 설정"}
                  aria-expanded={open}
                  onClick={() => expand(open ? undefined : id)}
                >
                  <ChevronDown size={17} />
                </button>
              </div>
              <button className="gm-target" onClick={() => jump(id)}>
                {!child && off.includes(id) ? "메뉴 숨김 · " : ""}
                {child ? labelFor(c, page) + " 페이지 · " : tabs ? "페이지 · " : "연결 · "}
                {labels[kind]} {hasContent(c, id) ? "보기" : "작성하기"} <ChevronRight size={14} />
              </button>
              {open && (
                <div className="gm-options">
                  <div>
                    <button disabled={siblings.indexOf(id) <= 0} onClick={() => move(id, -1)}>
                      <ArrowUp size={15} />
                      위로
                    </button>
                    <button
                      disabled={siblings.indexOf(id) === siblings.length - 1}
                      onClick={() => move(id, 1)}
                    >
                      <ArrowDown size={15} />
                      아래로
                    </button>
                  </div>
                  {tabs && <SectionPageField content={c} id={id} page={page} roots={roots} change={change} />}
                  <div>
                    <button onClick={() => change((old) => toggleSection(old, id))}>
                      <EyeOff size={15} />
                      영역 숨기기
                    </button>
                    <button
                      onClick={() => {
                        if (
                          !window.confirm(
                            "‘" +
                              labelFor(c, id) +
                              "’ 영역의 내용과 이곳에 연결된 버튼도 삭제돼요. 다른 영역과 보관함 사진은 남아요. 삭제할까요?",
                          )
                        )
                          return;
                        change((old) => removeSection(old, id));
                        expand(undefined);
                      }}
                    >
                      <Trash2 size={15} />
                      영역 삭제
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {hidden.length > 0 && (
        <details>
          <summary>숨긴 영역 {hidden.length}개</summary>
          {hidden.map((id) => (
            <button className="gm-reveal" key={id} onClick={() => change((old) => toggleSection(old, id))}>
              <Eye size={16} />
              {labelFor(c, id)} 다시 표시
            </button>
          ))}
        </details>
      )}
      {adding ? (
        <div className="gm-new">
          <label>
            메뉴 이름
            <input
              aria-label="새 메뉴 이름"
              placeholder={labels[kind]}
              maxLength={12}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            넣을 내용
            <select value={kind} onChange={(e) => setKind(e.target.value as PageSection)}>
              {kinds
                .filter((k) => repeatable.some((r) => r === k) || !included(k))
                .map((k) => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
            </select>
          </label>
          {tabs && (
            <label>
              표시할 페이지
              <select
                value={parent ?? ""}
                onChange={(e) => setParent((e.target.value as SectionId) || undefined)}
              >
                <option value="">새 페이지</option>
                {roots.map((k) => (
                  <option key={k} value={k}>
                    {labelFor(c, k)} 페이지
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div>
            <button onClick={() => setAdding(false)}>취소</button>
            <button onClick={add}>추가하기</button>
          </div>
        </div>
      ) : (
        <button className="gm-add" onClick={() => setAdding(true)}>
          <Plus size={17} />
          메뉴 · {tabs ? "페이지" : "영역"} 추가
        </button>
      )}
    </fieldset>
  );
}
