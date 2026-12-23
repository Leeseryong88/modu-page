import { ArrowUpRight, ArrowDown } from "lucide-react";
import type { ReactNode } from "react";
import { imageStyle } from "@/lib/image-layout";
import { labels, sectionsFor } from "@/lib/site-structure";
import type { SiteContent } from "@/lib/schema";
import "./profile-cover.css";

export function hasProfileCover(c: SiteContent) {
  return ["cinema", "ocean", "studio"].includes(c.layout.top);
}

export function ProfileCover({ content: c, src, anchor, photo, logo, fields, sections, priority = false }: {
  sections?: { id: string; label: string }[];
  content: SiteContent; src?: string; anchor?: (section: string) => string;
  photo?: ReactNode; logo?: ReactNode; fields?: { name: ReactNode; role: ReactNode; tagline: ReactNode };
  priority?: boolean;
}) {
  const initials = c.name.trim().split(/\s+/).map(word => Array.from(word)[0]).slice(0,2).join("").toUpperCase();
  const defaults:Record<string,string> = {about:"About",career:"Career",projects:"Work",services:"Services",schedule:"Schedule",contact:"Contact"};
  const menu = (sections ?? sectionsFor(c,!!fields).map(id=>({ id,label:c.navigation?.names[id] || labels[id] })))
    .map(({id,label})=>({id,label:c.navigation ? label : defaults[id]}));
  const link = (id: string, title: ReactNode) => anchor
    ? <a key={id} href={`#${anchor(id)}`}>{title}</a>
    : <span key={id}>{title}</span>;
  const Heading = anchor ? "h1" : "strong";
  const firstEvent = menu[0]?.id === "schedule" && !!c.schedule?.length;
  const destination = firstEvent ? "schedule" : menu.some(item=>item.id==="projects") && c.projects.length ? "projects" : c.inquiryEnabled !== false ? "inquiry" : "contact";
  const length = c.name.replace(/[^\x00-\x7F]/g,"xx").length;
  return <div className={`profile-cover pc-${c.layout.top} ${anchor ? "pc-live" : "pc-sample"}${fields ? " pc-edit" : ""}`}>
    <div className="pc-frame">
      {photo || (src && c.hero && <img className="pc-image" src={src} alt="" fetchPriority={priority ? "high" : "auto"} draggable={false} style={c.hero.crop || c.heroPosition !== "center" ? imageStyle(c.hero,c.heroPosition) : undefined} />)}
      <div className="pc-top">
        <div className="pc-monogram">{logo || `${initials || "M"}.`}</div>
        <div className="pc-menu">{menu.map(item => link(item.id, item.label))}</div>
      </div>
      <div className="pc-copy">
        <div className="pc-role">{fields?.role ?? (c.specialty || c.industry)}</div>
        <Heading className={`pc-name ${length > 14 ? "pc-long" : length > 9 ? "pc-medium" : ""}`}>{fields?.name ?? c.name}</Heading>
        <div className="pc-tagline">{fields?.tagline ?? c.tagline}</div>
        <div className="pc-more">{link(destination, <>{firstEvent ? menu[0].label+" 보기" : destination === "projects" ? "View work" : "Contact"} <ArrowUpRight /></>)}</div>
      </div>
      {anchor ? <a className="pc-scroll" aria-label="다음 섹션으로 이동" href={`#${anchor(menu[0].id)}`}><ArrowDown/></a>
        : <span className="pc-scroll"><ArrowDown /></span>}
    </div>
  </div>;
}
