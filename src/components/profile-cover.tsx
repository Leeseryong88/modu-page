import { ArrowUpRight, ArrowDown } from "lucide-react";
import { imageStyle } from "@/lib/image-layout";
import { labels, sectionsFor } from "@/lib/site-structure";
import { safeHttpUrl, type SiteContent } from "@/lib/schema";
import "./profile-cover.css";

export function hasProfileCover(c: SiteContent) {
  return ["cinema", "ocean", "studio", "motion"].includes(c.layout.top);
}
export function initialsFor(name:string) {
  if (/^[가-힣]{1,5}$/.test(name.trim())) return name.trim();
  return (name.trim().split(/\s+/).map(word => Array.from(word)[0]).slice(0,2).join("").toUpperCase() || "M")+".";
}

type ActionProps = {
  content: SiteContent; anchor?: (id:string)=>string;
  onExternal?: (url:string)=>void; editAction?: (index:number)=>void;
};

export function CoverActions({content:c, anchor, onExternal, editAction}:ActionProps) {
  const menu=sectionsFor(c,false);
  const focus=menu[0]==="schedule" ? "schedule" : menu.includes("projects") ? "projects" : menu[0];
  const buttons=c.actions?.map(({target,label,url},i)=>{
    const external=target==="external";
    if (!editAction && (!label.trim() || (external ? !url || !/^https:\/\//i.test(url) || !safeHttpUrl(url) : !menu.includes(target)))) return null;
    const text=<>{label || "버튼 이름"} <ArrowUpRight/></>;
    if (!anchor) return <span key={i}>{text}</span>;
    if (editAction) return <button type="button" data-path={`actions.${i}.label`} key={i} onClick={()=>editAction(i)}>{text}</button>;
    if (external) return onExternal
      ? <button type="button" key={i} onClick={()=>onExternal(url!)}>{text}</button>
      : <a key={i} href={url} target="_blank" rel="noopener noreferrer">{text}</a>;
    return <a key={i} href={"#"+anchor(target)}>{text}</a>;
  });
  if (buttons?.some(Boolean)) return <div className="pc-more">{buttons}</div>;
  const fallback=<>{c.navigation?.names[focus] || labels[focus]}{focus==="contact" ? "하기" : " 보기"} <ArrowUpRight/></>;
  return <div className="pc-more">{anchor ? <a href={"#"+anchor(focus)}>{fallback}</a> : <span>{fallback}</span>}</div>;
}

export function ProfileCover({ content:c, src, anchor, priority=false, editing=false, editAction, onExternal }: ActionProps & {
  src?: string; priority?:boolean; editing?:boolean;
}) {
  const menu = sectionsFor(c,false).map(id=>({id,label:c.navigation?.names[id] || labels[id]}));
  const first = menu[0];
  const length = c.name.replace(/[^\x00-\x7F]/g,"xx").length;
  const Heading = anchor ? "h1" : "strong";
  return <div data-type={c.typography} className={`profile-cover pc-${c.layout.top} ${anchor ? "pc-live" : "pc-sample"}`}>
    <div className="pc-frame" data-picture="hero">
      {src && c.hero && <img data-path="hero" className="pc-image" src={src} alt="" fetchPriority={priority ? "high" : "auto"} draggable={false}
        style={c.hero.crop || c.heroPosition !== "center" ? imageStyle(c.hero,c.heroPosition) : undefined} />}
      {!anchor && <div className="pc-top"><div className="pc-monogram">{initialsFor(c.name)}</div>
        <div className="pc-menu">{menu.map(item=><span key={item.id}>{item.label}</span>)}</div>
      </div>}
      <div className="pc-copy">
        <div className="pc-role" data-path="specialty">{c.specialty || c.industry || (editing && "직업 · 전문 분야")}</div>
        <Heading data-path="name" className={`pc-name ${length > 14 ? "pc-long" : length > 9 ? "pc-medium" : ""}`}>{c.name || "나의 이름"}</Heading>
        <div className="pc-tagline" data-path="tagline">{c.tagline || (editing && "어떤 일을 하는지 한 문장으로 소개해 보세요.")}</div>
        <CoverActions content={c} anchor={anchor} editAction={editAction} onExternal={onExternal}/>
      </div>
      {anchor ? <a className="pc-scroll" aria-label="다음 섹션으로 이동" href={"#"+anchor(first.id)}><ArrowDown/></a> : <span className="pc-scroll"><ArrowDown/></span>}
    </div>
  </div>;
}
