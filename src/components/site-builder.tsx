import { ArrowDown, ArrowUp, Eye, EyeOff, Layers, PanelTop, Rows3, PanelsTopLeft, Pencil } from "lucide-react";
import { hasContent, labels, navigationFor, presets, type Navigation, type PageSection } from "@/lib/site-structure";
import type { SiteContent } from "@/lib/schema";

export type ChangeSite = (update: (c:SiteContent)=>SiteContent) => void;
export function SiteBuilder({content:c, disabled, change, jump, choose}:{
  content:SiteContent; disabled:boolean; change:ChangeSite; jump:(id: PageSection | "hero")=>void; choose:(id: PageSection)=>void;
}) {
  const nav = navigationFor(c);
  function patch(settings:Partial<Navigation>) { change(old=>({...old,navigation:{...navigationFor(old),...settings}})); }
  function reorder(i:number,direction:number) {
    const order = [...nav.order]; order.splice(i+direction,0,...order.splice(i,1)); patch({order});
  }
  return <fieldset disabled={disabled} className="builder">
    <legend className="sr-only">사이트 구성</legend>
    <div className="builder-switch">{([["scroll","한 페이지",Rows3],["tabs","탭으로 분리",PanelsTopLeft]] as const).map(([mode,title,Icon])=>
      <button key={mode} aria-pressed={nav.mode===mode} onClick={()=>{patch({mode});choose(nav.order.find(id=>!nav.hidden.includes(id) && hasContent(c,id)) ?? nav.order.find(id=>!nav.hidden.includes(id)) ?? "contact");}}>
        <Icon size={23}/>{title}
      </button>)}</div>
    <p>{nav.mode === "tabs" ? "표지 아래에서 메뉴를 선택하면 해당 내용만 보여요." : "한 페이지에서 모든 내용을 위에서 아래로 읽어요."}</p>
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
          <button aria-label={title+(hidden ? " 표시" : " 숨기기")} onClick={()=>patch({hidden:hidden ? nav.hidden.filter(k=>k!==id):[...nav.hidden,id]})}>{hidden?<EyeOff/>:<Eye/>}</button>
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
export function DesignPresets({content,change,choose}:{content: SiteContent;change:ChangeSite;choose:(key:PageSection)=>void}) {
  const nav = navigationFor(content);
  return <div className="design-presets"><h3><Layers size={16}/>추천 구성</h3>
    <p>글과 사진을 유지하면서 표지, 순서, 메뉴 방식을 함께 바꿔요.</p>
    {presets.map(preset=><button key={preset.title} onClick={()=>{
      change(c=>({...c,layout:preset.layout,gallery:preset.gallery,navigation:{...navigationFor(c),order:preset.order,mode:preset.mode}}));
      choose(preset.order.find(id=>!nav.hidden.includes(id)) ?? "contact");
    }}><img src={preset.photo==="professional" ? "/images/use-cases/professional.webp" : "/images/examples-expanded/"+preset.photo+".webp"} alt=""/>
      <span><b>{preset.title}</b><small>{preset.description}</small></span></button>)}
    <h3>갤러리 모양</h3>
    <div className="gallery-choices">{([["classic","기본"],["tiles","정사각 격자"],["masonry","원본 비율"],["feature","큰 사진"]] as const).map(([value,label])=>
      <button key={value} aria-pressed={(content.gallery??"classic")===value} onClick={()=>{change(c=>({...c,gallery:value}));choose("projects");}}>{label}</button>)}</div>
    <h3>영역별 세부 디자인</h3>
  </div>;
}
