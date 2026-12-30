import { useEffect, useRef, useState, type MouseEvent } from "react";
import { isBlock, labelFor, navigationFor, sectionOrder, hasContent, pageFor, type SectionId, type SitePart } from "@/lib/page-model";
import type { SiteContent } from "@/lib/schema";

// One menu for both reading modes. Each preview instance has its own anchor namespace.
export function useSiteNavigation(
  c: SiteContent,
  preview: boolean,
  anchor: (id: string) => string,
  current?: SitePart,
  onSection?: (id: SitePart) => void,
  editing = false,
) {
  const config = navigationFor(c);
  const tabs = config.mode === "tabs";
  const keys = sectionOrder(c).filter(
    (id) => !config.hidden.includes(id) && (hasContent(c, id) || (editing && (current === id || id === "contact" || isBlock(id) || config.included?.includes(id)))),
  );
  const [section, setSection] = useState<SitePart>("hero");
  const focused = keys.find((key) => key === (current ?? section)) ?? keys[0];
  const active = tabs && focused ? pageFor(c, focused, keys) : section;
  const header = useRef<HTMLElement>(null);
  const sections = keys.map((id) => ({ id, label: labelFor(c, id) }));
  const keyList = keys.join(",");
  useEffect(() => {
    const bar = header.current;
    if (!bar || tabs) return;
    const page = bar.parentElement!;
    // After the first paint, measure actual section heights before any
    // scroll tracking, keyboard navigation or hash restoration.
    if (!preview) page.dataset.interactive = "";
    const targets = Array.from(page.querySelectorAll<HTMLElement>("[data-part]"));
    const scroller = preview
      ? bar.closest<HTMLElement>(".work-canvas,.site-example-dialog-body,.preview-page")
      : null;
    const root = scroller ?? window;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = bar.getBoundingClientRect().bottom + 36;
      const viewed = targets.filter((el) => el.getBoundingClientRect().top <= line).at(-1);
      const bottom = scroller
        ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
        : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      setSection(((bottom ? targets.at(-1) : viewed)?.dataset.part ?? "hero") as SitePart);
    };
    function watch() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    watch();
    root.addEventListener("scroll", watch, { passive: true });
    window.addEventListener("resize", watch);
    return () => {
      root.removeEventListener("scroll", watch);
      window.removeEventListener("resize", watch);
      cancelAnimationFrame(frame);
    };
  }, [preview, tabs, keyList]);
  useEffect(() => {
    if (preview) return;
    function followLink() {
      const name = location.hash.slice(1);
      const target = name === "inquiry" ? "contact" : name;
      if (keyList.split(",").includes(target)) {
        setSection(target as SectionId);
        requestAnimationFrame(() => document.getElementById(name)?.scrollIntoView({ block: "start" }));
      } else if (!name || name === "business-top") setSection("hero");
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    window.addEventListener("popstate", followLink);
    return () => {
      window.removeEventListener("hashchange", followLink);
      window.removeEventListener("popstate", followLink);
    };
  }, [preview, keyList]);

  function navigate(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    if (!href?.startsWith("#")) return;
    const inquiry = href === "#" + anchor("inquiry");
    const target = inquiry
      ? "contact"
      : href === "#" + anchor("business-top")
        ? "hero"
        : keys.find((key) => href === "#" + anchor(key));
    if (!target) return;
    event.preventDefault();
    if (!preview && window.location.hash !== href) history.pushState(null, "", href);
    setSection(target);
    onSection?.(target);
    requestAnimationFrame(() => {
      const node = document.getElementById(href.slice(1));
      node?.scrollIntoView({
        block: "start",
        behavior: tabs || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
      if (inquiry && !editing)
        node?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({ preventScroll: true });
      else node?.focus({ preventScroll: true });
    });
  }
  return {
    header,
    sections,
    navigate,
    active,
    tabs,
    visible: (id: SectionId) => keys.includes(id) && (!tabs || active === pageFor(c, id, keys)),
  };
}
