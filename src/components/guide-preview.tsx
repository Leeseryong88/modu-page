"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Expand, ScanEye } from "lucide-react";
import { type BusinessExample } from "@/lib/examples";
import { type GuideStep } from "@/lib/industry-guides";
import { labelFor } from "@/lib/page-model";
import { BusinessTemplate } from "./business-template";
import { ExamplePreviewDialog } from "./example-preview-dialog";

// Use the visitor renderer here and for the final confirmation. The small
// preview is inert. Its full-size counterpart supports all preview controls.
export function GuidePreview({ site, original, showOriginal, step, field, exampleMode, selectedPhoto }: {
  site: BusinessExample;
  original: BusinessExample;
  showOriginal: boolean;
  exampleMode: boolean;
  step: GuideStep;
  field: string;
  selectedPhoto?: string;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement>(null);
  const [full, setFull] = useState<"original" | "mine" | null>(null);
  const current = showOriginal ? original : site;
  const c = current.content;
  const offer = selectedPhoto ? c.services.findIndex(s => s.image?.id === selectedPhoto) : -1;
  const project = selectedPhoto ? c.projects.findIndex(p => p.image?.id === selectedPhoto) : -1;
  const intro = selectedPhoto && c.sectionPhotos?.about?.id === selectedPhoto;
  const item = offer >= 0 ? offer : project >= 0 ? project : Number(field.split("-")[1]) || 0;
  const service = c.services[item] ?? c.services.at(-1);
  const section = offer >= 0 ? "services" : project >= 0 ? "projects" : intro ? "about"
    : step === "offers" && service ? "services"
    : step === "schedule" && c.schedule?.length ? "schedule"
    : step === "visit" ? (field === "about" && c.about ? "about" : "contact")
    : step === "photos" && field.startsWith("caption-") && c.projects.length ? "projects" : "hero";
  const layout = [c.phone, c.address, c.hours, c.hero].map(Boolean).join();
  useLayoutEffect(() => {
    const panel = stage.current;
    if (!panel) return;
    const resize = () => {
      const width = Math.max(1, panel.clientWidth);
      const frame = width < 470 ? 800 : Math.max(width, 900);
      panel.style.setProperty("--guide-frame", frame + "px");
      panel.style.setProperty("--guide-scale", String(width / frame));
      let target = panel.querySelector<HTMLElement>('[data-part="' + section + '"]');
      if (!target || section === "hero") {
        panel.scrollTop = 0;
        return;
      }
      if (section === "services" && item > 0) target = target.querySelectorAll<HTMLElement>("article")[item] ?? target;
      if (section === "projects") target = target.querySelectorAll<HTMLElement>(".fo-frame")[item] ?? target;
      const y = target.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      const inset = Math.min(panel.clientHeight * 0.24, 74);
      panel.scrollTop = Math.max(0, panel.scrollTop + y - inset);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(panel);
    resize();
    return () => observer.disconnect();
  }, [step, section, field, item, current.slug, showOriginal, layout]);
  const selected = selectedPhoto ? [offer >= 0 ? service?.title : project >= 0 ? c.projects[project]?.title : intro ? c.about : ""]
    : step === "offers" ? service && [service.title, service.meta, service.description]
    : step === "visit" ? field === "about" ? [c.about] : [c.hours, c.address, c.phone]
    : step === "schedule" && c.schedule?.[0] ? [c.schedule[0].title, c.schedule[0].date, c.schedule[0].start, c.schedule[0].place]
    : undefined;
  return (
    <div className="cg-preview" data-view={selected?.some(Boolean) ? "detail" : "cover"}>
      <div className="cg-preview-header">
        <span><i />{showOriginal ? "원래 예시" : "내 사이트"}</span>
        {exampleMode && !showOriginal && (
          <button type="button" onClick={e => { opener.current = e.currentTarget; setFull("original"); }}>
            <ScanEye size={16} />예시 비교
          </button>
        )}
        <button type="button" data-expand onClick={e => { opener.current = e.currentTarget; setFull(showOriginal ? "original" : "mine"); }}>
          <Expand size={15} />전체 보기
        </button>
      </div>
      <div className="cg-stage" ref={stage} aria-label="실시간 미리보기" role="region" tabIndex={0}>
        <div inert>
          <BusinessTemplate content={c} key={current.slug + (showOriginal ? "-source" : "")} ownerId="example"
            exampleImages={current.imageSources} preview />
        </div>
      </div>
      {selected?.some(Boolean) && (
        <div className="cg-snapshot">
          {selectedPhoto && <img alt="" src={site.imageSources[selectedPhoto]} />}
          <strong>{labelFor(c, section)}</strong>
          <span>{selected.filter(Boolean).join(" · ")}</span>
        </div>
      )}
      <ExamplePreviewDialog example={!full ? null : full === "original" ? original : site} personal={full === "mine"}
        onClose={() => setFull(null)} opener={opener}
        footer={<>
          {exampleMode && !showOriginal && (
            <button className="cg-compare" type="button" onClick={() => setFull(full === "original" ? "mine" : "original")}>
              {full === "original" ? "내 사이트 보기" : "원래 예시 보기"}
            </button>
          )}
          <button type="button" className="cg-close-preview" onClick={() => setFull(null)}>작성으로 돌아가기</button>
        </>} />
    </div>
  );
}
