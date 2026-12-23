import { useEffect, useRef, useState, type MouseEvent } from "react";
import { labels, navigationFor, sectionsFor, type PageSection } from "@/lib/site-structure";
import type { SiteContent } from "@/lib/schema";

export function useSiteNavigation(c: SiteContent, editing: boolean, preview: boolean, anchor:(id:string)=>string,
  current?:PageSection, onSection?:(id:PageSection)=>void) {
  const config = navigationFor(c);
  const tabs = config.mode === "tabs";
  const keys = sectionsFor(c,editing);
  const [section,setSection] = useState<PageSection>();
  const active = keys.find(key => key === (current ?? section)) ?? keys[0];
  const bar = useRef<HTMLElement>(null);
  const sections = keys.map(id=>({id, label:config.names[id]?.trim() || labels[id]}));
  const keyList = keys.join(",");
  useEffect(()=>{
    if (!tabs || preview) return;
    function followLink() {
      const name = location.hash.slice(1);
      const target = name === "inquiry" ? "contact" : name;
      if (keyList.split(",").includes(target)) {
        setSection(target as PageSection);
        requestAnimationFrame(()=> (name === "inquiry" ? document.getElementById(name) ?? bar.current : bar.current)?.scrollIntoView({block:"start"}));
      } else if (!name) setSection(undefined);
    }
    followLink();
    window.addEventListener("hashchange",followLink);
    window.addEventListener("popstate",followLink);
    return ()=>{window.removeEventListener("hashchange",followLink);window.removeEventListener("popstate",followLink);};
  },[tabs,preview,keyList]);

  function navigate(event:MouseEvent<HTMLElement>) {
    if (!tabs || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    if (!href?.startsWith("#")) return;
    const inquiry = href === "#"+anchor("inquiry");
    const target = inquiry ? "contact" : keys.find(key => href === "#"+anchor(key));
    if (!target) return;
    event.preventDefault();
    if (!preview && window.location.hash !== href) history.pushState(null,"",href);
    setSection(target);
    onSection?.(target);
    requestAnimationFrame(()=>{
      const node = inquiry ? document.getElementById(anchor("inquiry")) ?? bar.current : bar.current;
      if (node) {
        node.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
        node.querySelector<HTMLElement>(inquiry ? "input:not([type=hidden])" : 'a[aria-current]')?.focus({preventScroll:true});
      }
    });
  }
  const navigation = tabs && <nav aria-label="사이트 탭" ref={bar} className="site-panes">
    {sections.map(({id,label})=><a key={id} href={"#"+anchor(id)} aria-current={active===id ? "page" : undefined}>{label}</a>)}
  </nav>;
  return {sections, navigation, navigate, active, tabs, visible:(id:PageSection)=>keys.includes(id) && (!tabs || active===id)};
}
