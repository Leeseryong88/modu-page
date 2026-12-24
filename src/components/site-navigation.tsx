import { useEffect, useRef, useState, type MouseEvent } from "react";
import { labels, navigationFor, sectionsFor, type PageSection, type SitePart } from "@/lib/site-structure";
import type { SiteContent } from "@/lib/schema";

// One menu for both reading modes. Each preview instance has its own anchor namespace.
export function useSiteNavigation(c: SiteContent, preview: boolean, anchor:(id:string)=>string,
  current?:SitePart, onSection?:(id:SitePart)=>void, editing=false) {
  const config = navigationFor(c);
  const tabs = config.mode === "tabs";
  const keys = sectionsFor(c,false);
  if (editing && current && current!=="hero" && current!=="contact" && !keys.includes(current) && !config.hidden.includes(current)) {
    keys.splice(keys.length-1,0,current);
  }
  const [section,setSection] = useState<SitePart>("hero");
  const active = keys.find(key=>key===(current ?? section)) ?? keys[0];
  const header = useRef<HTMLElement>(null);
  const sections = keys.map(id=>({id,label:config.names[id]?.trim() || labels[id]}));
  const keyList = keys.join(",");
  useEffect(()=>{
    if (preview) return;
    function followLink() {
      const name = location.hash.slice(1);
      const target = name === "inquiry" ? "contact" : name;
      if (keyList.split(",").includes(target)) {
        setSection(target as PageSection);
        requestAnimationFrame(()=>document.getElementById(name)?.scrollIntoView({block:"start"}));
      } else if (!name || name==="business-top") setSection("hero");
    }
    followLink();
    window.addEventListener("hashchange",followLink);
    window.addEventListener("popstate",followLink);
    return ()=>{window.removeEventListener("hashchange",followLink);window.removeEventListener("popstate",followLink);};
  },[preview,keyList]);

  function navigate(event:MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    if (!href?.startsWith("#")) return;
    const inquiry = href === "#"+anchor("inquiry");
    const target = inquiry ? "contact" : href==="#"+anchor("business-top") ? "hero" : keys.find(key => href === "#"+anchor(key));
    if (!target) return;
    event.preventDefault();
    if (!preview && window.location.hash !== href) history.pushState(null,"",href);
    setSection(target);
    onSection?.(target);
    requestAnimationFrame(()=>{
      const node = document.getElementById(href.slice(1));
      node?.scrollIntoView({block:"start",behavior:tabs || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
      if (inquiry && !editing) node?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({preventScroll:true});
      else node?.focus({preventScroll:true});
    });
  }
  return {header, sections, navigate, active, tabs, visible:(id:PageSection)=>keys.includes(id) && (!tabs || active===id)};
}
