import { ArrowUp,ArrowDown,Eye,EyeOff,Rows3,PanelsTopLeft,Pencil,PanelTop,Check,GalleryHorizontal,Grid2X2,Columns2,RectangleHorizontal } from "lucide-react";
import { applyDesign, designs, hasContent,labels,navigationFor,type Navigation,type PageSection,type SitePart } from "@/lib/site-structure";
import { COLORS } from "@/lib/brand";
import { SIGNATURES } from "@/lib/examples";
import { mediaUrl } from "@/lib/media";
import { ProfileCover } from "./profile-cover";
import type { SiteContent } from "@/lib/schema";

export type ChangeSite = (update: (c:SiteContent)=>SiteContent) => void;
export function SiteBuilder({content:c, disabled, change, jump, choose}:{
  content:SiteContent; disabled:boolean; change:ChangeSite; jump:(id: PageSection | "hero")=>void; choose:(id: PageSection)=>void;
}) {
  const nav = navigationFor(c);
  function patch(settings:Partial<Navigation>) { change(old=>({...old,navigation:{...navigationFor(old),...settings}})); }
  function reorder(i:number,direction:number) {
    const order = [...nav.order]; order.splice(i+direction,0,...order.splice(i,1)); patch({order}); if(!nav.hidden.includes(nav.order[i]))choose(nav.order[i]);
  }
  return <fieldset disabled={disabled} className="builder">
    <legend className="sr-only">사이트 구성</legend>
    <div className="builder-switch">{([["scroll","한 페이지",Rows3],["tabs","탭으로 분리",PanelsTopLeft]] as const).map(([mode,title,Icon])=>
      <button key={mode} aria-pressed={nav.mode===mode} onClick={()=>{patch({mode});choose(nav.order.find(id=>!nav.hidden.includes(id) && hasContent(c,id)) ?? nav.order.find(id=>!nav.hidden.includes(id)) ?? "contact");}}>
        <Icon size={23}/>{title}
      </button>)}</div>
    <p>{nav.mode === "tabs" ? "맨 위의 메뉴를 누르면 선택한 내용만 열려요." : "한 페이지에서 모든 내용을 위에서 아래로 읽어요."}</p>
    <h3>메뉴와 순서</h3>
    <p>이름을 눌러 편집 위치로 이동하세요. 빈 메뉴는 공개할 때 자동으로 빠져요.</p>
    <button className="builder-cover" onClick={()=>jump("hero")}><PanelTop size={18}/>표지와 프로필<Pencil size={14}/></button>
    {([...nav.order,"contact"] as PageSection[]).map((id,i)=>{
      const hidden = id !== "contact" && nav.hidden.includes(id);
      const title = nav.names[id]?.trim() || labels[id];
      return <div key={id} className="builder-item" data-hidden={hidden}>
        <button disabled={hidden} onClick={()=>jump(id)}><b>{title}</b><small>{hidden ? "비공개" : hasContent(c,id) ? "편집" : "추가"}</small></button>
        {id !== "contact" && <>
          <button aria-label={title+" 위로"} disabled={i===0} onClick={()=>reorder(i,-1)}><ArrowUp/></button>
          <button aria-label={title+" 아래로"} disabled={i===nav.order.length-1} onClick={()=>reorder(i,1)}><ArrowDown/></button>
          <button aria-label={title+(hidden ? " 표시" : " 숨기기")} onClick={()=>{patch({hidden:hidden ? nav.hidden.filter(k=>k!==id):[...nav.hidden,id]}); if(hidden)choose(id);}}>{hidden?<EyeOff/>:<Eye/>}</button>
        </>}
      </div>;
    })}
    <details><summary><Pencil size={14}/> 메뉴 이름 바꾸기</summary>
      {([...nav.order,"contact"] as PageSection[]).map(id=><label key={id}>{labels[id]}
        <input aria-label={labels[id]+" 메뉴 이름"} maxLength={12} placeholder={labels[id]} value={nav.names[id]??""} onChange={e=>patch({names:{...nav.names,[id]:e.target.value}})}/>
      </label>)}
    </details>
    <p>숨긴 내용은 초안에만 보관돼요. 변경 후 공개해야 방문자 화면에 반영돼요.</p>
  </fieldset>;
}

export function DesignPresets({content:c,change,choose,ownerId}:{content:SiteContent;change:ChangeSite;choose:(key:SitePart)=>void;ownerId:string}) {
  const nav=navigationFor(c);
  return <div className="look-picker">
    <p>{c.hero?"내 사진과 글을 적용한 모습입니다.":"대표 사진을 넣으면 내 사진으로 비교할 수 있어요."} 선택하면 전체 화면에 바로 적용돼요.</p>
    {designs.map((d,i)=>{
      const sample=SIGNATURES[i];
      const chosen=d.id===c.layout.top;
      return <button key={d.id} aria-label={d.name+" 디자인"} className="look-card" aria-pressed={chosen}
        onClick={()=>{change(o=>applyDesign(o,d));choose("hero");}}>
        <ProfileCover content={applyDesign(c.hero?c:sample.content,d)} src={c.hero?mediaUrl(ownerId,c.hero)+"?size=thumb":sample.hero}/>
        <span><b>{d.name}</b>{chosen && <Check size={17}/>}</span>
      </button>;
    })}
    <h3>글꼴과 배치</h3>
    <label className="cp-field"><span>제목 글꼴</span>
      <select value={c.typography??"default"} onChange={e=>{
        const typography=e.target.value as SiteContent["typography"];
        change(o=>({...o,typography}));choose("hero");
      }}>
        <option value="default">디자인 기본</option><option value="sans">고딕</option><option value="serif">명조</option>
      </select>
    </label>
    <label className="cp-field"><span>전문 분야 배치</span>
      <select value={c.serviceLayout??"auto"} onChange={e=>{
        const serviceLayout=e.target.value as SiteContent["serviceLayout"];
        change(o=>({...o,serviceLayout}));if(!nav.hidden.includes("services"))choose("services");
      }}>
        <option value="auto">사진에 맞춰 자동</option><option value="cards">카드형</option><option value="rows">목록형</option>
      </select>
    </label>
    <label className="cp-field"><span>후기 배치</span>
      <select value={c.reviewLayout??"cards"} onChange={e=>{
        const reviewLayout=e.target.value as SiteContent["reviewLayout"];
        change(o=>({...o,reviewLayout}));if(!nav.hidden.includes("reviews"))choose("reviews");
      }}>
        <option value="cards">카드 모아 보기</option><option value="spotlight">하나씩 넘겨 보기</option>
      </select>
    </label>
    <h3>강조 색상</h3>
    <div className="look-swatches">{Object.entries(COLORS).map(([color,swatch])=>
      <button key={color} aria-label={swatch.name} title={swatch.name} aria-pressed={c.color===color}
        style={{background:swatch.value}} onClick={()=>{change(o=>({...o,color:color as SiteContent["color"]}));choose(nav.order.find(k=>!nav.hidden.includes(k)&&hasContent(c,k))??"contact");}}>
        {c.color===color && <Check size={17}/>}</button>)}</div>
    <h3>포트폴리오 배치</h3>
    <div className="gallery-choices">{([["classic","대표작 강조",GalleryHorizontal],["tiles","정사각 격자",Grid2X2],["masonry","원본 비율",Columns2],["feature","큰 사진",RectangleHorizontal]] as const).map(([value,label,Icon])=>
      <button key={value} aria-pressed={(c.gallery??"classic")===value} onClick={()=>{change(o=>({...o,gallery:value}));if(!nav.hidden.includes("projects"))choose("projects");}}>
        <Icon size={18}/>{label}</button>)}</div>
    <label className="cp-check"><input type="checkbox" checked={!!c.illustrate} onChange={()=>{change(o=>({...o,illustrate:!o.illustrate}));choose(nav.order.find(k=>k!=="projects"&&!nav.hidden.includes(k)&&hasContent(c,k))??"hero");}}/>
    작업 사진을 소개와 활동에도 활용</label>
    <p>사진이 비어 있는 소개, 경력, 전문 분야, 일정에 공개한 작업 사진을 순서대로 보여줍니다.</p>
  </div>;
}
