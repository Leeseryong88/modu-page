"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronRight, ImagePlus, Plus, Trash2, X } from "lucide-react";
import type { Identity, StartPreferences } from "@/lib/personalize";
import { suggestedIndustry, type GuidePlan, type GuideStep } from "@/lib/industry-guides";
import type { IndustryTitle } from "@/lib/site-recipes";
import { labelFor, sectionsFor } from "@/lib/page-model";
import { PHOTO_ACCEPT } from "@/lib/photo-limits";
import { readOfferList } from "@/lib/guide-offers";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { START_PHOTO_LIMIT } from "@/lib/photo-plan";
import { starters } from "@/lib/starter";
import { imageIds, type SiteContent } from "@/lib/schema";
import { useStartKeyboard } from "@/hooks/use-start-keyboard";
import type { useStartPhotos } from "@/hooks/use-start-photos";

type Offer = NonNullable<StartPreferences["offers"]>[number];
type Change = (patch: StartPreferences) => void;
type Prefs = { plan: GuidePlan; value: StartPreferences; change: Change };

export function stepLabel(current: GuideStep, c: SiteContent) {
  switch (current) {
    case "profile": return "이름과 소개";
    case "offers": return labelFor(c, "services");
    case "photos": return "사진";
    case "schedule": return labelFor(c, "schedule");
    case "visit": return "안내와 연락처";
    case "review": return "최종 확인";
  }
}

export function ProfileFields({ identity, change, title, switchJob, applyJob, keepDesign, adaptedFrom }: {
  identity: Identity;
  change: (patch: Partial<Identity>) => void;
  title: string;
  switchJob: () => void;
  applyJob: (title: IndustryTitle) => void;
  keepDesign: boolean;
  adaptedFrom?: IndustryTitle;
}) {
  const suggestion = suggestedIndustry(identity.specialty);
  return (
    <>
      <label>이름 또는 상호 <span>필수</span>
        <input name="name" required autoComplete="off" placeholder="홈페이지에 보여 줄 이름" maxLength={30}
          value={identity.name} onChange={e => change({ name: e.target.value })} />
      </label>
      <div className="cg-role-label">
        <label htmlFor="cg-role">표지에 쓸 직업·업종</label>
        <button type="button" className="cg-text-button" onClick={switchJob}>업종 변경</button>
      </div>
      <input id="cg-role" name="specialty" maxLength={60} value={identity.specialty}
        placeholder="직업이나 업종을 직접 적어 주세요" onChange={e => change({ specialty: e.target.value })} />
      {adaptedFrom && (
        <div className="cg-note" data-adapted role="status">
          {identity.preferences?.template}에 맞춰 질문과 메뉴를 바꿨어요.{" "}
          <button type="button" className="cg-text-button" onClick={() => applyJob(adaptedFrom)}>{adaptedFrom} 구성으로 돌아가기</button>
        </div>
      )}
      {suggestion && suggestion !== identity.preferences?.template && (
        <button type="button" data-suggestion className="cg-text-button" onClick={() => applyJob(suggestion)}>
          {suggestion}에 맞춰 {keepDesign ? "질문과 메뉴" : "디자인과 질문"} 바꾸기
        </button>
      )}
      <label>한 줄 소개
        <input name="tagline" maxLength={80} placeholder={title} value={identity.tagline}
          onChange={e => change({ tagline: e.target.value })} />
      </label>
      <p className="cg-help">비워 두면 미리보기에 보이는 소개를 사용해요.</p>
    </>
  );
}

const blank = { id: "", title: "", meta: "", description: "" };
export function OfferFields({ value, plan, change }: Prefs) {
  const rows = value.offers?.length ? value.offers : [blank];
  const panel = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<number | null>(null);
  const [pasted, setPasted] = useState<string | null>(null);
  const [pasteDialog, setPasteDialog] = useState<HTMLDivElement | null>(null);
  useStartKeyboard(pasteDialog);
  const kept = rows.filter(row => row.title.trim() || row.meta.trim() || row.description.trim());
  const list = readOfferList(pasted ?? "", 6 - kept.length);
  function insertList() {
    if (!list.rows.length) return;
    nextFocus.current = kept.length;
    const added = list.rows.map(item => ({ ...item, id: crypto.randomUUID() }));
    change({ offers: [...kept, ...added] });
    setPasted(null);
  }
  useLayoutEffect(() => {
    if (nextFocus.current == null) return;
    const input = panel.current?.querySelector<HTMLInputElement>('[name="offer-' + nextFocus.current + '"]');
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center", behavior: "instant" });
    nextFocus.current = null;
  }, [value.offers]);
  function edit(index: number, updates: Partial<Offer>) {
    change({ offers: rows.map((row, i) =>
      i === index ? { ...row, id: row.id || crypto.randomUUID(), ...updates } : row) });
  }
  function add(title = "") {
    const free = rows.findIndex(row => !row.title.trim());
    if (free >= 0) {
      nextFocus.current = free;
      edit(free, { title });
    } else if (rows.length < 6) {
      nextFocus.current = rows.length;
      change({ offers: [...rows, { ...blank, title, id: crypto.randomUUID() }] });
    }
  }
  return (
    <div className="cg-offers" ref={panel}>
      <div className="cg-chips" role="group" aria-label="눌러서 항목 추가">
        {plan.examples.map(title => {
          const used = rows.some(row => row.title === title);
          return <button key={title} type="button" disabled={used || (rows.length >= 6 && rows.every(row => row.title.trim()))}
            onClick={() => add(title)}>{used ? <Check size={14} /> : <Plus size={14} />}{title}</button>;
        })}
      </div>
      {kept.length < 6 && <button className="cg-import cg-text-button" type="button" onClick={() => setPasted("")}>
        여러 항목 붙여넣기
      </button>}
      <Dialog open={pasted !== null} onOpenChange={open => { if (!open) setPasted(null); }}>
        <DialogContent ref={setPasteDialog} className="cg-paste-dialog" onPointerDownOutside={event => event.preventDefault()}
          onCloseAutoFocus={e => { if (panel.current?.contains(document.activeElement)) e.preventDefault(); }}>
          <DialogTitle>여러 항목 붙여넣기</DialogTitle>
          <DialogDescription>한 줄에 하나씩 적거나 표에서 복사해 오세요. 이름만 적어도 돼요.</DialogDescription>
          <label>이름 | {plan.meta} | 설명
            <textarea rows={5} value={pasted ?? ""} autoFocus aria-label="붙여넣을 항목"
              placeholder={plan.examples.join("\n")}
              onChange={event => setPasted(event.target.value)} />
          </label>
          {list.error && <p role="alert" className="field-error">{list.error}</p>}
          {list.rows.length > 0 && <ol aria-label="추가할 항목">
            {list.rows.map((row, index) => <li key={index}>
              <strong>{row.title}</strong>{row.meta && <span>{row.meta}</span>}
              {row.description && <p>{row.description}</p>}
            </li>)}
          </ol>}
          <Button type="button" disabled={!list.rows.length} onClick={insertList}>
            {list.rows.length ? list.rows.length + "개 추가하기" : "항목 추가하기"}
          </Button>
        </DialogContent>
      </Dialog>
      {rows.map((row, index) => (
        <fieldset key={index}>
          <legend>{index + 1}번째 항목</legend>
          <div className="cg-role-label">
            <label htmlFor={"cg-item-" + index}>항목 이름</label>
            {(row.id || rows.length > 1) && <button type="button" aria-label={index+1+"번째 항목 빼기"} onClick={() => {
              nextFocus.current = Math.max(0, index - 1);
              change({ offers: rows.filter((_, i) => i !== index) });
            }}><Trash2 size={15} />빼기</button>}
          </div>
          <input id={"cg-item-" + index} name={"offer-" + index} maxLength={30} value={row.title}
            onPaste={event => {
              const text = event.clipboardData.getData("text/plain");
              if (!row.title && !row.meta && !row.description && /[\r\n\t|｜]/.test(text.trim())) {
                event.preventDefault();
                setPasted(text);
              }
            }}
            placeholder={"예) " + plan.examples[index%3]} onChange={e => edit(index, { title: e.target.value })} />
          <label>{plan.meta}
            <input name={"meta-" + index} maxLength={80} value={row.meta} placeholder="필요할 때만 적어 주세요"
              onChange={e => edit(index, { meta: e.target.value })} />
          </label>
          <label>자세한 설명
            <textarea name={"description-" + index} rows={2} maxLength={400} value={row.description}
              placeholder={plan.detail} onChange={e => edit(index, { description: e.target.value })} />
          </label>
        </fieldset>
      ))}
      {rows.length < 6 && <button className="cg-add" type="button" onClick={() => add()}><Plus size={17} />항목 추가</button>}
    </div>
  );
}

export function EventFields({ value, plan, change }: Prefs) {
  const item = value.event ?? { id: "", title: "", date: "", start: "", place: "" };
  function edit(changes: Partial<typeof item>) {
    change({ event: { ...item, id: item.id || crypto.randomUUID(), ...changes } });
  }
  return (
    <>
      <label>일정 이름
        <input name="event-title" maxLength={70} placeholder={"예) " + plan.event} value={item.title}
          onChange={e => edit({ title: e.target.value })} />
      </label>
      <div className="cg-times">
        <label>날짜
          <input name="event-date" type="date" value={item.date} max="9999-12-31"
            onChange={e => edit({ date: e.target.value })} />
        </label>
        <label>시작 시각
          <input name="event-start" type="time" value={item.start} onChange={e => edit({ start: e.target.value })} />
        </label>
      </div>
      <label>모이는 곳
        <input name="event-place" maxLength={80} placeholder="장소 또는 온라인 참여 방법" value={item.place}
          onChange={e => edit({ place: e.target.value })} />
      </label>
      {value.event && <button className="cg-text-button" type="button" onClick={() => change({ event: undefined })}>
        이 일정 비우기
      </button>}
    </>
  );
}

export function VisitFields({ value, plan, change, placeholder }: Prefs & { placeholder: string }) {
  const timing = plan.path === "stay" ? "입장·퇴장 시간" :
    plan.group === "운동·교육" ? "수업 또는 상담 시간" :
    plan.group === "모임·행사" ? "정기 모임 또는 문의 시간" :
    plan.group === "의료·상담" ? "접수 또는 상담 시간" :
    ["창작·개인", "기업·기술", "시공·생활"].includes(plan.group) ? "연락 가능한 시간" : "영업시간";
  return (
    <>
      <label>{plan.intro}
        <textarea rows={3} name="about" maxLength={1000} placeholder={placeholder}
          value={value.about ?? ""} onChange={e => change({ about: e.target.value })} />
      </label>
      <p className="cg-help">비워 두면 미리보기의 안내문을 사용해요.</p>
      <label>{timing}
        <input name="hours" maxLength={100} value={value.hours ?? ""} placeholder={plan.path === "stay" ? "이용 가능한 시간" : "요일과 시간"}
          onChange={e => change({ hours: e.target.value })} />
      </label>
      <label>방문 주소
        <input name="address" maxLength={200} autoComplete="off" value={value.address ?? ""} placeholder="방문할 수 있는 곳이 있다면 적어 주세요"
          onChange={e => change({ address: e.target.value })} />
      </label>
      <label>공개할 전화번호
        <input name="phone" type="tel" autoComplete="off" maxLength={24} value={value.phone ?? ""}
          placeholder="비워 두어도 온라인 문의가 가능해요" onChange={e => change({ phone: e.target.value })} />
      </label>
    </>
  );
}

export function PhotoFields({ selection, c, captions, namePhoto, targets, place, onPhotoChange }: {
  onPhotoChange: () => void;
  targets: Record<string, string>;
  place: (id: string, target: string) => void;
  selection: ReturnType<typeof useStartPhotos>;
  c: SiteContent;
  captions: Record<string, string>;
  namePhoto: (id: string, title: string) => void;
}) {
  const { add, photos, reading, cover, select, remove, photoError } = selection;
  const file = useRef<HTMLInputElement>(null);
  const location = (id: string) => cover?.id === id ? "대표"
    : c.services.find(item => item.image?.id === id)?.title ??
      (id === c.sectionPhotos?.about?.id ? "소개" : "사진 모음");
  return (
    <>
      <input name="guide-files" hidden aria-label="홈페이지 사진 고르기" ref={file} type="file" multiple accept={PHOTO_ACCEPT}
        onChange={(e) => { if (e.target.files?.length) onPhotoChange(); void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <button className="cg-upload" type="button" disabled={!!reading || photos.length === START_PHOTO_LIMIT}
        onClick={() => file.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => {
          e.preventDefault(); if (e.dataTransfer.files.length) onPhotoChange(); void add(Array.from(e.dataTransfer.files));
        }}>
        <ImagePlus size={22} />
        <span>{reading || (photos.length ? "사진 더 넣기" : "내 사진 넣기")}</span>
        <small>{photos.length} / {START_PHOTO_LIMIT}장</small>
      </button>
      {photoError && <p role="alert" className="field-error">{photoError}</p>}
      {photos.length > 0 && (
        <>
          <p className="cg-help">표지에 쓸 사진을 누르세요. 다른 사진은 자동으로 배치하거나 위치를 직접 고를 수 있어요.</p>
          <div className="cg-pictures">
            {photos.map((photo, index) => (
              <div key={photo.id}>
                <button type="button" aria-pressed={photo === cover} disabled={!!reading}
                  aria-label={index+1 + "번째 사진을 대표로 선택"} onClick={() => { onPhotoChange(); select(photo.id); }}>
                  <img src={photo.src} alt="" />
                  <span>{location(photo.id)}</span>
                </button>
                <button type="button" aria-label={index+1+"번째 사진 빼기"} disabled={!!reading}
                  onClick={() => { onPhotoChange(); remove(photo); }}><X size={16} /></button>
              </div>
            ))}
          </div>
          {photos.length > 1 && (
            <details className="cg-placement">
              <summary>사진 위치 직접 정하기</summary>
              <p className="cg-help">소개와 각 항목에는 한 장씩 넣을 수 있어요. 자리를 바꾸면 먼저 있던 사진은 사진 모음에 남아요.</p>
              {photos.map((photo, index) => {
                if (photo.id === cover?.id) return null;
                const target = targets[photo.id] || "auto";
                const current = ["auto", "about", "projects"].includes(target) || c.services.some(item => item.id === target)
                  ? target : "projects";
                return (
                  <label key={photo.id}>
                    <img src={photo.src} alt="" />
                    <select name={"placement-" + index} aria-label={index + 1 + "번째 사진 위치"}
                      disabled={!!reading} value={current} onChange={event => place(photo.id, event.target.value)}>
                      <option value="auto">{current === "auto" ? "자동 · " + location(photo.id) : "자동 배치"}</option>
                      <option value="projects">사진 모음 · {labelFor(c, "projects")}</option>
                      {c.about && <option value="about">소개 · {labelFor(c, "about")}</option>}
                      {c.services.map(item => (
                        <option key={item.id} value={item.id}>{labelFor(c, "services")} · {item.title}</option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </details>
          )}
          {photos.some(photo => captions[photo.id] && !c.projects.some(item => item.id === photo.id)) &&
            <p className="cg-help">직접 쓴 사진 제목은 해당 사진을 사진 모음에 두면 다시 보여요.</p>}
          {!!c.projects.length && (
            <div className="cg-captions">
              <p>{labelFor(c, "projects")}에 표시할 제목</p>
              {c.projects.map((project, index) => (
                <label key={project.id}>
                  <img src={photos.find(photo => photo.id === project.id)?.src} alt="" />
                  <input aria-label={index+1+"번째 사진 모음 제목"} name={"caption-" + index}
                    placeholder={project.title} maxLength={50} value={captions[project.id] ?? ""}
                    onChange={e => namePhoto(project.id, e.target.value)} />
                </label>
              ))}
            </div>
          )}
        </>
      )}
      <p className="cg-help">{photos.length ? "직접 사용해도 되는 사진만 골라 주세요. 초안을 만들 때 보관함에 올라가요." :
        "지금은 그림으로 시작해도 좋아요. 편집기에서 언제든 사진으로 바꿀 수 있어요."}</p>
    </>
  );
}

export function ReviewFields({ value, plan, change, c, edit, design, setDesign, original }: Prefs & {
  c: SiteContent;
  edit: (step: GuideStep) => void;
  design: string;
  setDesign: (slug: string) => void;
  original: string;
}) {
  const count = imageIds(c).length;
  const sections = sectionsFor(c, false);
  const summary = {
    profile: c.name,
    offers: c.services.length ? c.services.map(item => item.title).join(" · ") : "항목 추가",
    visit: [c.hours, c.address, c.phone].filter(Boolean).join(" · ") || (value.about ? "소개와 온라인 문의" : "온라인 문의"),
    photos: count ? "직접 고른 사진 " + count + "장" : "기본 그림",
    schedule: c.schedule?.[0]?.date ? c.schedule[0].date + " " + c.schedule[0].title : "일정 추가",
  };
  return (
    <>
      <div className="cg-summary">
        {plan.steps.map(step => step !== "review" && (
          <button key={step} type="button" data-edit={step} onClick={() => edit(step)}>
            <strong>{stepLabel(step, c)}</strong><span>{summary[step]}</span><ChevronRight size={16} />
          </button>
        ))}
      </div>
      <label>표지에서 먼저 보여 줄 버튼
        <select name="priority" value={value.priority && sections.some(id => id === value.priority) ? value.priority : "auto"}
          onChange={e => change({ priority: e.target.value as StartPreferences["priority"] })}>
          <option value="auto">업종 추천 순서</option>
          {sections.map(id => <option key={id} value={id}>{labelFor(c, id)}</option>)}
        </select>
      </label>
      <label>디자인
        <select name="design" value={design} onChange={e => setDesign(e.target.value)}>
          {!starters.some(row => row.example.slug === original) && <option value={original}>처음 고른 예시</option>}
          {starters.map(({ design: item, example }) => (
            <option value={example.slug} key={item.id}>{item.name}{example.slug === original ? " · 처음 선택" : ""}</option>
          ))}
        </select>
      </label>
    </>
  );
}
