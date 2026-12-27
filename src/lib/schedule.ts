import { z } from "zod";
import { CONTENT_POLICY } from "./content-policy";
import type { SiteRecord } from "./schema";
import { eventSchema, type SiteEvent } from "./site-structure";

import { byDate, dayInKorea } from "./schedule-dates";
export * from "./schedule-dates";
export function blankEvent(date=dayInKorea()):SiteEvent {
  return {id:crypto.randomUUID(),date,until:"",start:"",end:"",place:"",title:"",detail:"",status:"open",url:""};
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

export function scheduleHidden(site:SiteRecord) {
  return !!(site.draft.navigation?.hidden.includes("schedule") ||
    (site.status==="published" && site.published?.navigation?.hidden.includes("schedule")));
}

// A pending removal in the full editor must still be manageable while visitors see it.
export function scheduleRows(site:SiteRecord) {
  const drafts=site.draft.schedule??[];
  const live=site.status==="published" ? site.published?.schedule??[] : [];
  const published=new Map(live.map(e=>[e.id,e]));
  const rows=drafts.map(entry=>{
    const current=published.get(entry.id);
    published.delete(entry.id);
    const changed=!!current && (Object.keys(entry) as (keyof SiteEvent)[]).some(key=>entry[key]!==current[key]);
    return {entry,live:current,changed,onlyPublic:false};
  });
  for (const entry of published.values()) rows.push({entry,live:entry,changed:false,onlyPublic:true});
  return rows.sort((a,b)=>byDate(a.entry,b.entry));
}
