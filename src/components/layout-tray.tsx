import { useLayoutEffect, useRef } from "react";
import { Check } from "lucide-react";
import type { SiteContent } from "@/lib/schema";
import { kindFor, labelFor, sectionView, studioDesigns, type SitePart } from "@/lib/site-structure";
import { mediaUrl } from "@/lib/media";
import { updateSection } from "@/lib/section-edit";
import { SectionLayout, type ChangeSite } from "./site-builder";
import { ProfileCover } from "./profile-cover";

// A cover choice affects only layout.top. The full design picker also changes
// typography presets, gallery presentation and color, so it remains separate.
function cover(c: SiteContent, top: SiteContent["layout"]["top"]): SiteContent {
  return c.layout.top === top ? c : { ...c, layout: { ...c.layout, top } };
}
export function LayoutTray({ part, content, ownerId, change, close }: {
  part: SitePart; content: SiteContent; ownerId: string; change: ChangeSite; close: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const kind = kindFor(content, part);
  useLayoutEffect(() => {
    const selected = root.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    selected?.scrollIntoView({block:"nearest",inline:"nearest"});
    (selected ?? root.current?.querySelector("button"))?.focus({preventScroll:true});
  }, [part]);
  return (
    <div className="layout-tray" role="region" aria-label="영역 배치" ref={root}>
      <div className="tray-title">
        <strong>{part === "hero" ? "표지 배치" : labelFor(content, part) + " 모양"}</strong>
        <button onClick={close}><Check size={16} />완료</button>
      </div>
      <div className="tray-strip">
        {part === "hero" ? studioDesigns.map(({id, name}) =>
          <button key={id} aria-label={name + " 표지"} className="tray-cover" aria-pressed={content.layout.top === id}
            onClick={(e) => {
              e.currentTarget.scrollIntoView({inline:"nearest",block:"nearest"});
              change((old) => cover(old, id));
            }}>
            <div aria-hidden="true" inert>
              <ProfileCover content={cover(content,id)} src={content.hero ? mediaUrl(ownerId,content.hero,undefined,"thumb") : undefined} />
            </div>
            {name}
          </button>
        ) : (
          <SectionLayout expanded part={kind} id={part} c={sectionView(content, part)}
            change={(update) => change((old) => updateSection(old, part, update))} global={change}/>
        )}
      </div>
    </div>
  );
}
