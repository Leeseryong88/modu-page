"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, ChevronLeft, Search, X } from "lucide-react";
import { businessCopy } from "@/lib/business-copy";
import { industryThumbnail } from "@/lib/template-catalog";
import { findIndustries, industryFromProfile, industryGroups, professionLabel } from "@/lib/industry-guides";
import type { IndustryTitle } from "@/lib/site-recipes";
import { DialogTitle } from "./ui/dialog";

export type PickIndustry = (template: IndustryTitle | "직접 입력", specialty: string) => void;

export function IndustryPicker({ choose, selected, back, keepDesign, children }: {
  choose: PickIndustry;
  selected?: IndustryTitle | "직접 입력";
  back?: () => void;
  keepDesign: boolean;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<(typeof industryGroups)[number]>();
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const term = search.trim();
  const found = findIndustries(search, group);
  const preferred = industryFromProfile(term);
  const exact = found.find(row => row.title === preferred);
  const suggested = term ? exact ?? (found.length === 1 ? found[0] : undefined) : undefined;
  function pick(title: IndustryTitle) {
    choose(title, professionLabel(title, term));
  }
  function scrollTop() {
    results.current?.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <div className="cg-picker">
      <header>
        {back && <button type="button" onClick={back}><ChevronLeft size={17} />작성으로 돌아가기</button>}
        <DialogTitle tabIndex={-1}>어떤 일을 하세요?</DialogTitle>
        <p>{keepDesign ? "예시 디자인은 유지하고, 선택한 업종에 맞춰 질문과 메뉴를 바꿔요." :
          "직업이나 업종을 고르면 사진과 글이 담긴 홈페이지가 열려요."}</p>
        {children}
        <div className="cg-search">
          <Search aria-hidden size={20} />
          <input ref={input} type="text" inputMode="search" enterKeyHint="search" maxLength={60}
            aria-label="직업 또는 업종 검색" placeholder="카페, 변호사, 필라테스 강사…"
            value={search} onChange={e => { setGroup(undefined); setSearch(e.target.value); scrollTop(); }}
            onKeyDown={e => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (suggested) pick(suggested.title);
              else if (term && !found.length) choose("직접 입력", term);
              else results.current?.querySelector("button")?.focus();
            }} />
          {search && <button type="button" aria-label="검색어 지우기" onClick={() => {
            setSearch(""); input.current?.focus(); scrollTop();
          }}><X size={18} /></button>}
        </div>
        <div className="cg-filters" role="group" aria-label="분야별로 찾기">
          {[undefined, ...industryGroups].map(item => (
            <button key={item ?? "all"} type="button" aria-pressed={group === item}
              onClick={() => { setSearch(""); setGroup(item === group ? undefined : item); scrollTop(); }}>
              {item ?? "전체"}
            </button>
          ))}
        </div>
      </header>
      <div ref={results} className="cg-results">
        <p role="status">{found.length ? (group ?? "업종별 디자인") + " " + found.length + "개" : "일치하는 업종이 없어요. 입력한 직업명으로 시작해 보세요."}</p>
        <div className="cg-tiles">
          {found.map(row => (
            <button type="button" key={row.title} data-template={row.title}
              aria-pressed={selected === row.title} onClick={() => pick(row.title)}>
              <img src={industryThumbnail(row.title,row.art)} alt="" width={100} height={75} loading="lazy" />
              <span><strong>{row.title}</strong>
                <small>{row.names.services ?? businessCopy(row.industry).services} · {row.names.contact ?? "문의"}</small>
              </span>
              {selected === row.title && <Check size={17} aria-hidden />}
            </button>
          ))}
        </div>
      </div>
      <footer>
        <button type="button" className={term && !found.length ? "cg-custom" : ""} data-custom
          onClick={() => choose("직접 입력", term)}>
          <span>{!term ? "목록에 없는 직업 직접 입력" : suggested ? "직접 입력" : "‘" + term + "’ 직접 입력하기"}</span>
          {!suggested && <ArrowRight size={17} />}
        </button>
        {suggested && (
          <button type="button" className="cg-custom" data-suggested={suggested.title} onClick={() => pick(suggested.title)}>
            <span>{suggested.title} 구성으로 시작</span><ArrowRight size={17} />
          </button>
        )}
      </footer>
    </div>
  );
}
