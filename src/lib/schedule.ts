import { z } from "zod";
import { CONTENT_POLICY } from "./content-policy";
import type { SiteContent, SiteRecord } from "./schema";
import { sectionsFor } from "./page-model";
import { inPeriod } from "./subscription";
import { eventSchema, type SiteEvent } from "./site-structure";

import { byDate, dayInKorea } from "./schedule-dates";
export * from "./schedule-dates";
export type SchedulePurpose = NonNullable<SiteContent["schedulePurpose"]>;

export function offersBookings(content?: Pick<SiteContent,"navigation"|"schedule"|"schedulePurpose"|"scheduleView"> | null) {
  if (!content || content.navigation?.hidden.includes("schedule") || content.navigation?.pendingRemoval?.includes("schedule")) return false;
  return !!content.schedule?.some((entry) => entry.bookingCapacity) ||
    (content.schedulePurpose === "booking" && (content.scheduleView === "calendar" || !!content.schedule?.length));
}

export function blankEvent(date=dayInKorea(), purpose: SchedulePurpose = "share"):SiteEvent {
  return {id:crypto.randomUUID(),date,until:"",start:"",end:"",place:"",title:"",detail:"",status:"open",url:"",...(purpose==="booking" && { bookingCapacity:1 })};
}

export function copyEvent(event:SiteEvent):SiteEvent {
  function nextWeek(date:string) {
    const d=new Date(date+"T00:00:00Z");
    d.setUTCDate(d.getUTCDate()+7);
    return d.toISOString().slice(0,10);
  }
  return {...event,id:crypto.randomUUID(),date:nextWeek(event.date),until:event.until?nextWeek(event.until):""};
}

const revision = z.number().int().nonnegative();
export const scheduleChangeSchema = z.discriminatedUnion("action",[
  z.object({action:z.literal("save"),revision,entry:eventSchema,publish:z.boolean(),rights:z.literal(CONTENT_POLICY).optional()}).strict(),
  z.object({action:z.literal("delete"),revision,id:z.string().uuid()}).strict(),
]);
export type ScheduleChange = z.infer<typeof scheduleChangeSchema>;

// The menu label can be hidden independently of the section. An empty
// calendar counts, but an unused slot in the navigation order does not.
export function hasSchedule(content: SiteContent | null) {
  return !!content && !content.navigation?.pendingRemoval?.includes("schedule") &&
    sectionsFor(content, false).includes("schedule");
}

export function liveSchedule(site: SiteRecord) {
  return site.status === "published" && !!site.slug && inPeriod(site) && hasSchedule(site.published);
}

export function scheduleRestriction(site: SiteRecord) {
  if (site.status !== "published" || !site.slug || !site.published || !inPeriod(site))
    return "홈페이지를 먼저 공개해 주세요. 일정 영역이 있는 공개 사이트에만 일정을 추가할 수 있어요.";
  if (!hasSchedule(site.draft))
    return "편집기에서 ‘일정(달력)’ 슬라이드를 추가하거나 복구한 뒤 홈페이지를 업데이트해 주세요.";
  if (!hasSchedule(site.published))
    return "공개된 홈페이지에 일정 영역이 없어요. 편집기에서 일정 영역을 포함해 홈페이지를 업데이트해 주세요.";
  return "";
}

// A pending removal in the full editor must still be manageable while visitors see it.
export function scheduleRows(site:SiteRecord) {
  const drafts=site.draft.schedule??[];
  const live=site.status==="published" ? site.published?.schedule??[] : [];
  const published=new Map(live.map(e=>[e.id,e]));
  const rows=drafts.map(entry=>{
    const current=published.get(entry.id);
    published.delete(entry.id);
    const changed=!!current && (Object.keys({ ...current, ...entry }) as (keyof SiteEvent)[]).some(key=>entry[key]!==current[key]);
    return {entry,live:current,changed,onlyPublic:false};
  });
  for (const entry of published.values()) rows.push({entry,live:entry,changed:false,onlyPublic:true});
  return rows.sort((a,b)=>byDate(a.entry,b.entry));
}
