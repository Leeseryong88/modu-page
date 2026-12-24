"use client";
import { useState } from "react";
import { CalendarDays, Link2, ChevronLeft, ChevronRight, ArrowUpRight, List, Pencil, Plus } from "lucide-react";
import { blankEvent, byDate, dateLabel, dayInKorea, includesDate, statuses } from "@/lib/schedule";
import { eventSchema, MAX_EVENTS, type SiteEvent } from "@/lib/site-structure";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

const pad = (n:number) => String(n).padStart(2,"0");

export function EventFields({item,setItem,compact=false}:{item:SiteEvent;setItem:(item:SiteEvent)=>void;compact?:boolean}) {
  const [expanded,setExpanded]=useState(Boolean(item.url || item.detail));
  const optional=<>
    <label>신청·안내 링크 (선택)<input type="url" maxLength={500} value={item.url} placeholder="https://" onChange={e=>setItem({...item,url:e.target.value})}/></label>
    <label>상세 설명<textarea rows={2} maxLength={300} value={item.detail} onChange={e=>setItem({...item,detail:e.target.value})}/></label>
  </>;
  return <>
    <label>일정 이름<input required maxLength={70} placeholder="예: 제주 프리다이빙 입문반" value={item.title} onChange={e=>setItem({...item,title:e.target.value})}/></label>
    <div className="event-pair">
      <label>시작일<input type="date" required value={item.date} onChange={e=>setItem({...item,date:e.target.value})}/></label>
      <label>종료일 (선택)<input type="date" min={item.date} value={item.until} onChange={e=>setItem({...item,until:e.target.value})}/></label>
      <label>시작 시각 (선택)<input type="time" value={item.start} onChange={e=>setItem({...item,start:e.target.value})}/></label>
      <label>종료 시각 (선택)<input type="time" value={item.end} onChange={e=>setItem({...item,end:e.target.value})}/></label>
    </div>
    <label>장소<input maxLength={80} placeholder="예: 제주 서귀포 또는 온라인" value={item.place} onChange={e=>setItem({...item,place:e.target.value})}/></label>
    <label>상태<select value={item.status} onChange={e=>setItem({...item,status:e.target.value as SiteEvent["status"]})}>
      {Object.entries(statuses).map(([key,value])=><option key={key} value={key}>{value}</option>)}
    </select></label>
    {compact ? <details className="plan-optional" open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)}>
      <summary>신청 링크와 상세 설명 (선택)</summary>
      {optional}
    </details> : optional}
  </>;
}

export function MonthCalendar({month,day,events,select,onMonth,allowEmpty=false,today}:{
  month:string;day:string;events:SiteEvent[];select:(day:string)=>void;onMonth:(month:string)=>void;
  allowEmpty?:boolean;today?:string;
}) {
  const firstDay = new Date(month+"-01T12:00:00Z");
  const lastDay = new Date(Date.UTC(firstDay.getUTCFullYear(),firstDay.getUTCMonth()+1,0)).getUTCDate();
  function changeMonth(delta:number) {
    const date = new Date(month+"-01T12:00:00Z");
    date.setUTCMonth(date.getUTCMonth()+delta);
    onMonth(date.toISOString().slice(0,7));
  }
  return <>
      <div className="month-controls"><button aria-label="이전 달" onClick={()=>changeMonth(-1)}><ChevronLeft/></button>
        <strong aria-live="polite">{month.slice(0,4)}년 {Number(month.slice(5))}월</strong>
        <button aria-label="다음 달" onClick={()=>changeMonth(1)}><ChevronRight/></button></div>
      <div className="month-grid">{[..."일월화수목금토"].map(s=><span key={s}>{s}</span>)}
        {Array.from({length:firstDay.getUTCDay()},(_,i)=><i key={i}/>)}
        {Array.from({length:lastDay},(_,i)=>{
          const date = month+"-"+pad(i+1);
          const count = events.filter(e=>includesDate(e,date)).length;
          return <button key={date} disabled={!allowEmpty && !count} aria-current={date===today?"date":undefined} aria-label={date+" 일정 "+count+"개"} aria-pressed={day===date} onClick={()=>select(day===date?"":date)}>{i+1}{count>0 && <i/>}</button>;
        })}
      </div>
  </>;
}

export function ScheduleEditor({ entries, disabled, onChange }: { entries: SiteEvent[]; disabled: boolean; onChange: (events: SiteEvent[]) => void }) {
  const [item,setItem] = useState<SiteEvent | null>(null);
  const [error,setError] = useState("");
  const [deleting,setDeleting] = useState(false);
  function open(e:SiteEvent) { setItem(e); setError(""); setDeleting(false); }
  const exists = entries.some(e => e.id === item?.id);
  return <div className="schedule-builder">
    <button className="builder-add" disabled={disabled || entries.length >= MAX_EVENTS} onClick={() => open(blankEvent())}><Plus size={17}/> 일정 추가 ({entries.length}/{MAX_EVENTS})</button>
    {[...entries].sort(byDate).map(e => <button key={e.id} data-field={"schedule."+e.id} data-open-on-edit="true" disabled={disabled} onClick={() => open(e)}>
      <span>{dateLabel(e)} · {statuses[e.status]}</span><strong>{e.title}</strong><Pencil size={15}/>
    </button>)}
    <Dialog open={!!item} onOpenChange={value => { if (!value) setItem(null); }}>
      {item && <DialogContent className="event-dialog">
        <DialogTitle>{exists ? "일정 수정" : "새 일정"}</DialogTitle>
        <DialogDescription>한국 시간 기준입니다. 사이트를 공개하거나 업데이트하면 방문자에게 보여요.</DialogDescription>
        <form onSubmit={ev => {
          ev.preventDefault();
          if (deleting || disabled) return;
          const parsed = eventSchema.safeParse(item);
          if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
          onChange(exists ? entries.map(entry => entry.id === item.id ? parsed.data : entry) : [...entries,parsed.data]);
          setItem(null);
        }}>
          <fieldset disabled={disabled || deleting}>
            <EventFields item={item} setItem={setItem}/>
          </fieldset>
          {error && <p className="field-error" role="alert">{error}</p>}
          {deleting ? <div className="dialog-actions"><span>초안에서 삭제할까요?</span><Button type="button" variant="outline" onClick={()=>setDeleting(false)}>취소</Button>
            <Button type="button" variant="destructive" onClick={()=>{onChange(entries.filter(row=>row.id!==item.id));setItem(null);}}>삭제 확인</Button></div>
          : <div className="dialog-actions">{exists && <Button type="button" variant="ghost" onClick={()=>setDeleting(true)}>삭제</Button>}
            <Button type="button" variant="outline" onClick={()=>setItem(null)}>취소</Button><Button type="submit" disabled={disabled}>초안에 적용</Button></div>}
        </form>
      </DialogContent>}
    </Dialog>
  </div>;
}

export function Schedule({ entries, anchor, inquiry, preview, edit, onInquiry }: {
  entries: SiteEvent[]; anchor:string; inquiry?:string; preview:boolean; edit?:()=>void; onInquiry:(name:string)=>void;
}) {
  const events = [...entries].sort(byDate);
  const [calendar,setCalendar] = useState(false);
  const [month,setMonth] = useState("");
  const [day,setDay] = useState("");
  const [demo,setDemo] = useState(false);
  const [share,setShare] = useState("");
  async function shareCalendar() {
    const address = location.origin + location.pathname + "#" + anchor;
    try {
      await navigator.clipboard.writeText(address);
      setShare("일정 링크를 복사했어요.");
    } catch { setShare(address); }
  }
  function openCalendar() {
    const today = dayInKorea();
    const first = events.find(e => (e.until || e.date) >= today) ?? events.at(-1);
    const focus = first && includesDate(first,today) ? today : first?.date ?? today;
    setMonth(focus.slice(0,7)); setDay(""); setCalendar(true);
  }
  const shown = !calendar ? events : events.filter(e => day ? includesDate(e,day) : e.date <= month+"-31" && (e.until || e.date) >= month+"-01");
  return <section aria-label="일정 목록과 달력" className="schedule-block">
    <div className="event-nav">
      <button aria-pressed={!calendar} onClick={()=>setCalendar(false)}><List size={16}/>목록</button>
      <button aria-pressed={calendar} onClick={openCalendar}><CalendarDays size={16}/>달력</button>
      {!preview && <button className="manage-events" onClick={shareCalendar}><Link2 size={16}/>링크 복사</button>}
      {edit && <button className="manage-events" onClick={edit}><Pencil size={15}/>일정 관리</button>}
    </div>
    {share && <p role="status" className="event-zone">{share}</p>}
    {calendar && <>
      <MonthCalendar month={month} day={day} events={events} select={setDay} onMonth={value=>{setMonth(value);setDay("");}}/>
      {day && <button className="month-reset" onClick={()=>setDay("")}>이달 전체 일정 보기</button>}
    </>}
    <p className="event-zone">한국 시간 (KST) · {shown.length}개 일정</p>
    {!shown.length && <p>{edit ? "일정 관리에서 수업, 행사, 상담 가능일을 추가하세요." : "등록된 일정이 없습니다."}</p>}
    {shown.map(e=><article key={e.id} className="event-row" data-path={"schedule."+e.id}>
      <div><strong>{dateLabel(e)}</strong><p>{e.start || "종일"}{e.end && " – "+e.end}</p></div>
      <div><span className={`event-status status-${e.status}`}>{statuses[e.status]}</span>
        <h3>{e.title}</h3>{e.place && <p>{e.place}</p>}{e.detail && <p className="preserve-lines">{e.detail}</p>}</div>
      {e.status !== "closed" && (e.url ? preview ? <button onClick={()=>setDemo(true)}>링크 미리보기 <ArrowUpRight size={16}/></button>
        : <a href={e.url} target="_blank" rel="noopener noreferrer">{e.status === "open" ? "신청하기" : "자세히 보기"} <ArrowUpRight size={16}/></a>
        : inquiry && e.status === "open" && <a href={"#"+inquiry} onClick={()=>onInquiry(dateLabel(e)+(e.start ? " "+e.start : "")+" · "+e.title)}>일정 문의 <ArrowUpRight size={16}/></a>)}
    </article>)}
    {demo && <p role="status">미리보기에서는 외부 신청 페이지로 이동하지 않아요.</p>}
  </section>;
}
