"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarDays, Check, Copy, Eye, Link2, MapPin, Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useSite } from "@/hooks/use-site";
import { api, ApiError } from "@/lib/api-client";
import { publicSiteUrl } from "@/lib/brand";
import { blankEvent, copyEvent, dateLabel, dayInKorea, eventPurpose, includesDate, scheduleAccess, scheduleLink, scheduleRows, submittedEvent, type ScheduleChange } from "@/lib/schedule";
import { CONTENT_POLICY } from "@/lib/content-policy";
import type { SiteRecord } from "@/lib/schema";
import { eventSchema, MAX_EVENTS, type SiteEvent } from "@/lib/site-structure";
import { ManagementFrame } from "./management-frame";
import { EventFields } from "./schedule-editor";
import { SchedulePreview } from "./schedule-preview";
import { MonthCalendar } from "./schedule";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./events.css";
import "./structure.css";
import "./schedule-manager.css";

type Row = ReturnType<typeof scheduleRows>[number];
export type Operation = {mode:"add"|"copy"; entry:SiteEvent} | {mode:"edit"|"delete"; entry:SiteEvent; row:Row};
const periods = { all:"전체", upcoming:"예정·진행 중", past:"지난 일정" };
const shortDate=(date:string)=>date.slice(5).replace("-",".");
const weekDay=(date:string)=>"일월화수목금토"[new Date(date+"T00:00:00Z").getUTCDay()];

export function ScheduleManager() {
  const {site,setSite,loading,error,reload}=useSite();
  return <ManagementFrame current="schedule" className="planner">
    {loading ? <div className="state-panel" role="status">일정을 불러오고 있어요…</div>
    : error || !site ? <div className="state-panel" role="alert"><p>{error}</p><Button onClick={reload}>다시 시도</Button></div>
    : <Agenda site={site} onSaved={setSite} reload={reload}/>}
  </ManagementFrame>;
}

export function CalendarNotice({site,booking = false}:{site:SiteRecord;booking?:boolean}) {
  const {restriction, full, canPublish}=scheduleAccess(site);
  if (restriction) {
    const removed = site.draft.navigation?.pendingRemoval?.includes("schedule");
    return <div className="plan-info plan-calendar-help" role="note">
      <CalendarDays size={28} aria-hidden/>
      <div>
        <strong>{restriction}</strong>
        <p>{removed
          ? "편집기에서 삭제한 일정 옆의 톱니바퀴를 눌러 복구해 주세요."
          : "편집기에서 슬라이드 경계의 + 또는 모바일의 ‘슬라이드 추가’를 눌러 ‘일정(달력)’을 선택하세요."}</p>
      </div>
      <Button asChild><Link href="/dashboard/editor">{site.revision ? "홈페이지 편집하기" : "홈페이지 만들기"}</Link></Button>
    </div>;
  }
  if (full) return <div className="plan-info" role="note">
    일정과 예약은 합쳐서 {MAX_EVENTS}개까지 등록할 수 있어요. 지난 일정을 삭제하면 새 일정을 추가할 수 있어요.
  </div>;
  if (canPublish) return null;
  return <div className="plan-info" role="note">
    {booking ? "예약 일정은 초안에 저장돼요. 달력이 있는 홈페이지를 공개하면 예약을 받을 수 있어요."
      : "일정은 초안에 저장돼요. 달력이 있는 홈페이지를 공개하면 방문자에게 보여요."}{" "}
    <Link href="/dashboard/editor">홈페이지 편집하기</Link>
  </div>;
}

function Agenda({site,onSaved,reload}:{site:SiteRecord;onSaved:(site:SiteRecord)=>void;reload:()=>void}) {
  const today=dayInKorea();
  const [month,setMonth]=useState(today.slice(0,7));
  const [day,setDay]=useState("");
  const [period,setPeriod]=useState<keyof typeof periods>("all");
  const [search,setSearch]=useState("");
  const [modal,setModal]=useState<Operation|null>(null);
  const [error,setError]=useState("");
  const [conflict,setConflict]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [copied,setCopied]=useState(false);
  const [manual,setManual]=useState(false);
  const [preview,setPreview]=useState<{ id?: string; draft:boolean }>();
  const [calendarOpen,setCalendarOpen]=useState(false);
  const rows=scheduleRows(site, "share");
  const {canAdd,canPublish,canSeeLive,canSeeDraft}=scheduleAccess(site);
  const publicLink=canSeeLive && site.slug ? scheduleLink(publicSiteUrl(site.slug), site.published?.schedule, "share") : "";
  const previewDraft = !canSeeLive || (canSeeDraft && rows.some(row=>!row.onlyPublic) &&
    !site.published?.schedule?.some(entry=>eventPurpose(entry)==="share"));
  const query=search.trim().toLowerCase();
  const matches=rows.filter(({entry})=>!query || [entry.title,entry.place,entry.detail].some(t=>t.toLowerCase().includes(query)));
  let shown=matches.filter(({entry})=>{
    if (day) return includesDate(entry,day);
    const past=(entry.until||entry.date)<today;
    return period==="all" || (period==="past"?past:!past);
  });
  if (!day && period==="past") shown.reverse();
  if (!day && period==="all") {
    const upcoming=shown.filter(({entry})=>(entry.until||entry.date)>=today);
    const past=shown.filter(({entry})=>(entry.until||entry.date)<today);
    shown=[...upcoming,...past.reverse()];
  }

  useEffect(()=>{
    if (!copied) return;
    const timeout=setTimeout(()=>setCopied(false),2400);
    return ()=>clearTimeout(timeout);
  },[copied]);
  async function share() {
    if (!publicLink) return;
    try { await navigator.clipboard.writeText(publicLink);setCopied(true);setManual(false); }
    catch { setManual(true); }
  }
  function chooseDay(value:string) {
    setDay(value);setPeriod("all");
    if (value) setMonth(value.slice(0,7));
  }
  function open(action:Operation) {
    if ((action.mode==="add" || action.mode==="copy") && !canAdd) return;
    setNotice("");setError("");setConflict(false);setModal(action);
  }
  function add() {open({mode:"add",entry:blankEvent(day||today,"share")});}
  async function commit(change:ScheduleChange) {
    if (busy) return;
    setBusy(true);setError("");
    try {
      const next=await api<SiteRecord>("/api/site/schedule",{method:"PATCH",body:JSON.stringify(change)},site.ownerId);
      onSaved(next);setModal(null);
      window.dispatchEvent(new Event("bookings-updated"));
      if (change.action==="save") {
        const entry=change.entry;
        setMonth(entry.date.slice(0,7));
        setSearch("");setPeriod("all");
        setDay(day && includesDate(entry,day)?day:"");
        setNotice(`‘${entry.title}’ 일정을 ${change.publish?"홈페이지에 반영했어요.":"초안에 저장했어요."}`);
      } else {
        setNotice("일정을 삭제했어요.");
      }
    } catch (e) {
      setConflict(e instanceof ApiError && e.status===409);
      setError(e instanceof Error ? e.message : "저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setBusy(false); }
  }

  return <>
    <div className="plan-header">
      <div><h1>일정 관리</h1><p>홈페이지에 안내할 일정을 관리하세요. 예약 일정은 <Link href="/dashboard/bookings" style={{textDecoration:"underline"}}>예약 관리</Link>에서 확인할 수 있어요.</p></div>
      <div className="plan-buttons">
        {(canSeeLive || canSeeDraft) && <Button variant="outline" onClick={()=>setPreview({draft:previewDraft})}><Eye size={18}/>일정 미리보기</Button>}
        <Button disabled={!canAdd} onClick={add}><Plus size={19}/>{day?shortDate(day)+" ":""}일정 추가</Button>
      </div>
    </div>
    {manual && publicLink && <p className="notice" role="status">주소를 선택해 복사해 주세요. <span className="selectable">{publicLink}</span></p>}
    <CalendarNotice site={site}/>
    {notice && <div className="plan-saved" role="status"><Check size={17}/>{notice}<button aria-label="알림 닫기" onClick={()=>setNotice("")}><X size={16}/></button></div>}

    {(canSeeDraft || canSeeLive || rows.length>0) && <div className="plan-layout">
      <aside className="plan-side" aria-label="날짜 선택">
        <button className="plan-calendar-toggle" aria-expanded={calendarOpen} onClick={()=>setCalendarOpen(!calendarOpen)}>
          <CalendarDays size={17}/>{day?day.replaceAll("-","."):"날짜 선택"}<span>{calendarOpen?"접기":"달력 보기"}</span>
        </button>
        <div className="plan-calendar" data-expanded={calendarOpen}>
          <MonthCalendar month={month} day={day} events={matches.map(r=>r.entry)} today={today} allowEmpty={canAdd}
            select={chooseDay} onMonth={value=>{setMonth(value);chooseDay("");}}/>
          <div className="plan-today"><button onClick={()=>chooseDay(today)}>오늘</button>
            <button onClick={()=>chooseDay("")} disabled={!day}>날짜 선택 해제</button></div>
        </div>
        <div className="plan-site">
          <span>{site.draft.name||"내 홈페이지"}</span>
          <p>초안의 안내 일정 {rows.filter(row=>!row.onlyPublic).length}개 · 일정과 예약 합산 {site.draft.schedule?.length??0} / {MAX_EVENTS}개</p>
          {publicLink && <div className="plan-share">
            <a href={publicLink} target="_blank" rel="noopener noreferrer">공개 일정 보기 <ArrowUpRight size={15}/></a>
            <button onClick={share}>{copied?<Check size={16}/>:<Link2 size={16}/>}{copied?"복사됨":"일정 링크 복사"}</button>
          </div>}
        </div>
      </aside>
      <section className="plan-main" aria-label="일정 목록">
        <div className="plan-controls">
          <div className="plan-filters" role="group" aria-label="기간">
            {(Object.keys(periods) as (keyof typeof periods)[]).map(key=>
              <button key={key} aria-pressed={!day && period===key} onClick={()=>{setPeriod(key);setDay("");}}>{periods[key]}</button>)}
          </div>
          <label className="plan-search"><Search size={17}/><input type="search" aria-label="일정 검색" placeholder="일정 이름, 장소 검색" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        </div>
        <div className="plan-summary"><h2>{day?`${day.replaceAll("-",".")} (${weekDay(day)})`:period==="all"?"전체 일정":periods[period]} <span>{shown.length}</span></h2>
          <span>한국 시간 기준</span><button aria-label="일정 새로고침" onClick={reload}><RefreshCw size={15}/></button></div>
        {!shown.length ? <div className="plan-empty"><CalendarDays size={32} strokeWidth={1.5}/>
          <h3>{!rows.length?(canAdd?"첫 일정을 등록해 보세요":"등록된 일정이 없어요"):query?"검색 결과가 없어요":"이 기간에 등록된 일정이 없어요"}</h3>
          {query || period!=="all" ? <Button variant="outline" onClick={()=>{setSearch("");chooseDay("");}}>전체 일정 보기</Button>
          : canAdd && <p>상단의 일정 추가 버튼으로 등록할 수 있어요.</p>}
        </div> : <div className="plan-rows">{shown.map(row=>{
          const e=row.entry;
          const canEdit=!row.onlyPublic || canAdd;
          const label=row.onlyPublic?"공개본에만 있음":row.changed?"수정한 초안":row.live?"공개 중":"초안";
          return <article key={e.id} className="plan-row">
            <time dateTime={e.date}><span>{e.date.slice(0,4)}</span><strong>{shortDate(e.date)}</strong>{weekDay(e.date)}요일</time>
            <div className="plan-event">
              <div className="plan-badges"><span data-status="notice">안내</span><span data-draft={!row.live||row.changed||row.onlyPublic}>{label}</span></div>
              <h3><button disabled={!canEdit} onClick={()=>open({mode:"edit",entry:e,row})}>{e.title}</button></h3>
              <div className="plan-meta"><span>{e.until && e.until!==e.date ? dateLabel(e)+" · ":""}{e.start||"종일"}{e.end && " – "+e.end}</span>
                {e.place && <span><MapPin size={14}/>{e.place}</span>}</div>
              {row.changed && row.live && <p>현재 공개 중인 일정은 ‘{row.live.title}’ {dateLabel(row.live)} {row.live.start}입니다.</p>}
            </div>
            <div className="plan-tools">
              {((row.live && canSeeLive) || (!row.onlyPublic && canSeeDraft)) &&
                <button aria-label={e.title+" 미리보기"} onClick={()=>setPreview({id:e.id,draft:!row.onlyPublic && canSeeDraft && (!row.live || row.changed || !canSeeLive)})}><Eye size={16}/>미리보기</button>}
              <button aria-label={e.title+" 수정"} disabled={!canEdit} onClick={()=>open({mode:"edit",entry:e,row})}><Pencil size={15}/>수정</button>
              <button aria-label={e.title+" 복제"} disabled={!canAdd} onClick={()=>open({mode:"copy",entry:copyEvent(e)})}><Copy size={15}/>복제</button>
              <button aria-label={e.title+" 삭제"} onClick={()=>open({mode:"delete",entry:e,row})}><Trash2 size={15}/>삭제</button>
            </div>
          </article>;
        })}</div>}
      </section>
    </div>}
    {preview && <SchedulePreview site={site} target={preview} close={()=>setPreview(undefined)}/>}
    {modal && <EventDialog action={modal} revision={site.revision} canPublish={canPublish} error={error}
      busy={busy} conflict={conflict} reload={reload} close={()=>setModal(null)} commit={commit}/>}
  </>;
}

export function EventDialog({action,revision,canPublish,error,busy,conflict,reload,close,commit}:{
  action:Operation;revision:number;canPublish:boolean;error:string;busy:boolean;conflict:boolean;reload:()=>void;
  close:()=>void;commit:(change:ScheduleChange)=>void;
}) {
  const [entry,setEntry]=useState(action.entry);
  const [validation,setValidation]=useState("");
  const deleting=action.mode==="delete";
  const published="row" in action ? action.row.live : undefined;
  const title=eventPurpose(entry)==="booking" ? {add:"예약 일정 추가",edit:"예약 일정 수정",copy:"예약 일정 복제",delete:"예약 일정을 삭제할까요?"}[action.mode] : {add:"새 일정",edit:"일정 수정",copy:"일정 복제",delete:"일정을 삭제할까요?"}[action.mode];
  function save(publish:boolean) {
    const result=eventSchema.safeParse(submittedEvent(entry));
    if (!result.success) {setValidation(result.error.issues[0].message);return;}
    setValidation("");commit({action:"save",revision,entry:result.data,publish,...(publish?{rights:CONTENT_POLICY}:{})});
  }
  return <Dialog open onOpenChange={value=>{if(!value && !busy) close();}}>
    <DialogContent className={"plan-dialog"+(deleting?"":" event-dialog")} onPointerDownOutside={e=>{if (busy || entry!==action.entry) e.preventDefault();}}>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{deleting ? (published?"공개 홈페이지에서도 즉시 사라져요. 삭제한 일정은 복구할 수 없어요.":"초안에서 이 일정을 삭제합니다. 삭제 후 복구할 수 없어요.")
        : action.mode==="copy"?"기존 일정보다 일주일 뒤로 설정했어요. 날짜와 시각을 확인해 주세요.":entry.bookingCapacity?"예약 방식을 고르고 운영 일정을 정하세요. 시간은 한국 기준입니다.":"한국 시간 기준입니다. 일정 이름과 시작일만 입력해도 등록할 수 있어요."}</DialogDescription>
      <form onSubmit={e=>{e.preventDefault();if(!deleting && !busy && !conflict) save(false);}}>
        {deleting ? <div className="plan-delete"><strong>{entry.title}</strong><p>{dateLabel(entry)} {entry.start}</p>
          {(entry.bookingCapacity || published?.bookingCapacity) && <p>이미 받은 신청 내역은 예약 관리에 남아요. 신청자에게 변경 사항을 직접 알려 주세요.</p>}
          {action.row.changed && published && <p>공개본 ‘{published.title}’ {dateLabel(published)} {published.start}도 삭제됩니다.</p>}</div>
        : <>
          <fieldset disabled={busy||conflict}><EventFields compact purposeLocked item={entry} setItem={value=>{setEntry(value);setValidation("");}}/></fieldset>
          <p className="plan-hint">{canPublish?<>이 일정만 바로 반영돼요. 공개·반영 버튼을 누르면 게시 권한과 <a href="/terms#content-policy" target="_blank" rel="noopener" style={{textDecoration:"underline"}}>게시 기준</a>을 확인한 것으로 기록돼요.</>:"초안에만 저장하며 방문자에게는 반영되지 않아요."}</p>
        </>}
        {(validation || error) && <p className="field-error" role="alert">{validation||error}</p>}
        <div className="dialog-actions">
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>취소</Button>
          {conflict ? <Button type="button" onClick={reload}>최신 일정 불러오기</Button>
          : deleting ? <Button type="button" variant="destructive" disabled={busy} onClick={()=>commit({action:"delete",revision,id:entry.id})}>{busy?"삭제 중…":"일정 삭제"}</Button>
          : <><Button type="submit" variant={canPublish?"outline":"default"} disabled={busy}>{busy && !canPublish?"저장 중…":"초안 저장"}</Button>
            {canPublish && <Button type="button" disabled={busy} onClick={()=>save(true)}>{busy?"저장 중…":published?"저장하고 반영":"저장하고 공개"}</Button>}</>}
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
