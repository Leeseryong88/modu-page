"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Plus, Minus, Maximize2 } from "lucide-react";
import { EXAMPLES, SIGNATURES, type BusinessExample } from "@/lib/examples";
import { exampleEditorHref } from "@/lib/start-path";
import { SiteHeader } from "./site-header";
import { ExamplePreviewDialog } from "./example-preview-dialog";
import { CompanyFooter } from "./company-footer";
import { ProfileCover } from "./profile-cover";
import { QuickStart } from "./quick-start";
import "./modu.css";

const faq = [
  ["웹사이트를 만들어 본 적이 없어도 되나요?", "네. 원하는 표지에 이름과 전문 분야, 한 줄 소개를 입력해 시작하세요. 편집 화면에서 글을 직접 고치고 사진을 끌어다 놓으면 됩니다. 코딩이나 별도의 서버 설정은 필요 없어요."],
  ["어떤 내용을 담을 수 있나요?", "자기소개, 경력, 서비스, 포트폴리오와 강의 일정을 담을 수 있어요. 구성에서 한 페이지 또는 탭으로 나누기를 선택하고, 메뉴 이름과 순서를 바꿔보세요."],
  ["사진을 한 번에 여러 장 올릴 수 있나요?", "사진 메뉴에서 최대 60장을 한 번에 선택해 갤러리에 추가하세요. 정사각 격자, 원본 비율, 큰 사진 등 작업에 어울리는 모양으로 바꿀 수 있어요."],
  ["강습이나 행사 일정을 어떻게 공유하나요?", "일정 메뉴에서 날짜와 장소, 모집 상태를 채우고 공개하세요. 방문자가 목록과 달력으로 확인하고 신청 링크 또는 문의 양식으로 연락할 수 있어요."],
  ["사이트 주소를 직접 정할 수 있나요?", "첫 공개 때 추천 주소를 그대로 쓰거나, 영문 소문자와 숫자, 하이픈을 조합해 3~30자의 주소를 정할 수 있어요. 공개 이후에는 주소가 고정돼 기존 링크와 QR 코드를 계속 쓸 수 있습니다."],
  ["공개 후에도 수정할 수 있나요?", "관리 화면에서 언제든 수정할 수 있어요. 임시저장하면 나만 볼 수 있고, 공개 내용 업데이트를 누르면 방문자에게도 반영됩니다. 필요할 때 비공개로 돌릴 수 있어요."],
  ["전화번호 없이 협업 제안을 받을 수 있나요?", "온라인 문의를 켜두면 방문자가 연락처와 내용을 남길 수 있습니다. 로그인한 소유자만 문의함에서 내용을 확인하고 상담 상태와 메모를 관리할 수 있어요."],
];
const steps = [
  ["나를 보여줄 디자인 선택", "직업별 예시를 열어보고 내 이야기와 어울리는 표지를 고르세요."],
  ["사진과 이력으로 채우기", "사진을 한 번에 올리고, 소개와 작업, 강의 일정을 한 페이지나 탭으로 구성하세요."],
  ["내 주소로 공개하고 공유하기", "공개 버튼을 누르면 링크와 QR 코드가 생겨요. 명함이나 SNS에 넣고 협업 문의를 받아보세요."],
];
const filters = ["전체","개인·창작자","전문가","클래스·모임","매장·비즈니스"];
const size = SIGNATURES.length;
const pad = (n: number) => String(n).padStart(2,"0");

export function Landing() {
  const [index,setIndex] = useState(0);
  const [quick,setQuick] = useState(false);
  const [preview,setPreview] = useState<BusinessExample | null>(null);
  const [filter,setFilter] = useState("전체");
  const [expanded,setExpanded] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const drag = useRef<number | null>(null);
  const active = SIGNATURES[index];
  const items = EXAMPLES.filter(item => filter === "전체" || item.audience === filter);
  function move(direction: number) { setIndex(i => (i + direction + size) % size); }
  function show(example: BusinessExample) {
    opener.current = document.activeElement as HTMLElement;
    setPreview(example);
  }
  function start() { setQuick(true); }
  return <div className="mp">
    <SiteHeader onStart={start}/>
    <main id="main">
      <section className="mp-intro">
        <h1>내 이름이 <br className="mp-title-break"/><span>브랜드<svg viewBox="0 0 220 22" preserveAspectRatio="none" aria-hidden="true"><path d="M2 17C45 4 139 -2 217 9C218 10 219 12 217 13C151 8 78 10 6 22Z" fill="currentColor"/></svg></span>가 되는 곳</h1>
        <p>나의 전문성과 작업을 담은 퍼스널 브랜딩 사이트를<br className="mp-mobile"/> 코딩 없이 완성하세요.</p>
        <button className="mp-cta" onClick={start}>내 사이트 만들기 <ArrowRight/></button>
      </section>
      <section className="mp-show" aria-label="전문가 사이트 미리보기" aria-roledescription="캐러셀"
        onKeyDown={event => { if (event.key === "ArrowLeft") move(-1); if (event.key === "ArrowRight") move(1); }}>
        <div className="mp-track" onPointerDown={e => { drag.current = e.clientX; }}
          onPointerCancel={() => { drag.current = null; }}
          onPointerUp={e => {
            if (drag.current !== null && Math.abs(e.clientX - drag.current)>40) {
              move(e.clientX < drag.current ? 1 : -1);
            }
          }}
          onClickCapture={e => {
            if (drag.current !== null && e.detail && Math.abs(e.clientX - drag.current)>40) {
              e.preventDefault(); e.stopPropagation();
            }
            drag.current=null;
          }}>
          {SIGNATURES.map((item,i) => {
            const position = (i - index + size + 1) % size - 1;
            return <button key={item.slug} className="mp-scene" data-pos={position} tabIndex={position ? -1 : 0}
              aria-label={position ? `${item.category} 표지 선택` : `${item.category} 사이트 전체 보기`}
              onClick={() => position ? move(position) : show(item)}>
              <ProfileCover content={item.content} src={item.hero} priority={i === 0} />
              {!position && <span className="mp-zoom"><Maximize2 size={17}/> 전체 보기</span>}
            </button>;
          })}
          <button className="mp-prev" aria-label="이전 표지" onClick={() => move(-1)}><ChevronLeft/></button>
          <button className="mp-next" aria-label="다음 표지" onClick={() => move(1)}><ChevronRight/></button>
        </div>
        <div className="mp-caption">
          <div className="mp-pages" role="group" aria-label="표지 선택">{SIGNATURES.map((item,i) => <button key={item.slug} aria-pressed={index===i} onClick={() => setIndex(i)} aria-label={item.category} />)}</div>
          <button onClick={() => show(active)} aria-live="polite">{active.category} <ArrowUpRight size={17}/></button>
          <Link href={exampleEditorHref(active.slug)}>이 템플릿 사용하기 <ArrowRight size={16}/></Link>
        </div>
      </section>

      <section className="mp-wrap mp-examples" id="examples">
        <div className="mp-title"><h2>직업별 사이트 템플릿</h2><p>실제 페이지를 둘러보고 내 사이트로 가져오세요.</p></div>
        <div className="mp-filters" role="group" aria-label="템플릿 분류">{filters.map(label =>
          <button key={label} aria-pressed={filter === label} onClick={() => {setFilter(label);setExpanded(false);}}>{label}</button>)}</div>
        <div className="mp-gallery">
          {items.slice(0,expanded ? items.length : 6).map(ex => <article key={ex.slug}>
            <button className="mp-picture" aria-label={`${ex.category} 예시 전체 보기`} onClick={() => show(ex)}>
              <img loading="lazy" src={ex.hero} alt="" /><span><Maximize2 size={18}/></span>
            </button>
            <div><button onClick={() => show(ex)}><strong>{ex.content.name}</strong><span>{ex.category}</span></button>
              <Link href={exampleEditorHref(ex.slug)} aria-label={`${ex.content.name} 템플릿으로 시작`}>사용하기 <ArrowUpRight/></Link></div>
          </article>)}
        </div>
        {items.length > 6 && <button className="mp-expand" onClick={() => setExpanded(!expanded)}>{expanded ? <>접기 <Minus/></> : <>템플릿 더 보기 <Plus/></>}</button>}
      </section>
      <section id="how-it-works" className="mp-steps">
        <div className="mp-wrap">
          <div className="mp-process">
            <h2>첫 소개부터 공개까지<br/>세 단계로 끝내세요.</h2>
            <ol>{steps.map(([title,desc],i) => <li key={title}><span>{pad(i+1)}</span><div><strong>{title}</strong><p>{desc}</p></div></li>)}</ol>
            <button className="mp-cta" onClick={start}>내 이름으로 미리 보기 <ArrowRight/></button>
          </div>
          <div className="mp-print">
            <ProfileCover content={SIGNATURES[2].content} src={SIGNATURES[2].hero}/>
            <div><b>Selected Work</b><div>{SIGNATURES[2].content.projects.map(p => <img loading="lazy" key={p.id} alt={p.title} src={SIGNATURES[2].imageSources[p.image!.id]}/>)}</div></div>
          </div>
        </div>
      </section>
      <section id="faq" className="mp-wrap mp-faq"><h2>자주 묻는 질문</h2>
        <div>{faq.map(([q,a]) => <details key={q}><summary>{q}<Plus/></summary><p>{a}</p></details>)}</div>
      </section>
      <section className="mp-end"><h2>내 이름을 건 첫 사이트</h2><button className="mp-cta" onClick={start}>지금 시작하기 <ArrowUpRight/></button></section>
    </main>
    <CompanyFooter/>
    <ExamplePreviewDialog example={preview} onClose={() => setPreview(null)} opener={opener}/>
    {quick && <QuickStart initial={index} close={() => setQuick(false)}/>}
  </div>;
}
