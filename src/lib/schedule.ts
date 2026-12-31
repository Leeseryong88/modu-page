import { z } from "zod";
import { planKey, plusDays as shiftDate } from "./booking-plan";
import { CONTENT_POLICY } from "./content-policy";
import type { SiteContent, SiteRecord } from "./schema";
import { sectionsFor } from "./page-model";
import { inPeriod } from "./subscription";
import { eventSchema, MAX_EVENTS, type SiteEvent } from "./site-structure";

import { byDate, dayInKorea, eventPurpose } from "./schedule-dates";
export * from "./schedule-dates";
export type SchedulePurpose = NonNullable<SiteContent["schedulePurpose"]>;

export function offersBookings(content?: Pick<SiteContent,"navigation"|"schedule"|"schedulePurpose"|"scheduleView"> | null) {
  if (!content || content.navigation?.hidden.includes("schedule") || content.navigation?.pendingRemoval?.includes("schedule")) return false;
  return !!content.schedule?.some((entry) => entry.bookingCapacity) ||
    (content.schedulePurpose === "booking" && (content.scheduleView === "calendar" || !!content.schedule?.length));
}

export function blankEvent(date=dayInKorea(), purpose: SchedulePurpose = "share"):SiteEvent {
  return {id:crypto.randomUUID(),date,until:"",start:"",end:"",place:"",title:"",detail:"",status:purpose === "booking" ? "open" : "notice",url:"",...(purpose==="booking" && { bookingCapacity:1 })};
}

export { shiftDate };

export function moveEvent(event: SiteEvent, date: string): SiteEvent {
  if (!date || !event.date || !event.until) return { ...event, date };
  const delta = (Date.parse(date) - Date.parse(event.date)) / 86_400_000;
  const next = { ...event, date, until: shiftDate(event.until, delta) };
  if (event.bookingPlan?.excluded) {
    next.bookingPlan = { ...event.bookingPlan, excluded: event.bookingPlan.excluded.map((day) => shiftDate(day, delta)) };
  }
  return next;
}

export function withDuration(event: SiteEvent, minutes: number): SiteEvent {
  if (!event.start || !event.date) return event;
  const end = new Date(event.date + "T" + event.start + ":00Z");
  end.setUTCMinutes(end.getUTCMinutes() + minutes);
  if (!Number.isFinite(end.valueOf()) || end.getUTCFullYear() > 9999) return event;
  const iso = end.toISOString();
  const date = iso.slice(0, 10);
  return { ...event, until: date === event.date ? "" : date, end: iso.slice(11, 16) };
}

// Normalize on explicit save only. Reading older public schedules must not rewrite them.
export function submittedEvent(event: SiteEvent): SiteEvent {
  return event.bookingCapacity === undefined ? { ...event, status: "notice" } : event;
}

export function copyEvent(event: SiteEvent): SiteEvent {
  return { ...moveEvent(event, shiftDate(event.date, 7)), id: crypto.randomUUID() };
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

// Saving a draft depends on its own calendar. Only an explicit publication
// needs a matching active calendar in the visitor's version.
export function scheduleRestriction(site: SiteRecord, publish = false) {
  if (!hasSchedule(site.draft))
    return "이 기능을 사용하려면 홈페이지에 달력을 추가해 주세요.";
  if (!publish) return "";
  if (site.status !== "published" || !site.slug || !site.published || !inPeriod(site))
    return "홈페이지를 먼저 공개해 주세요. 지금은 초안에 저장할 수 있어요.";
  if (!hasSchedule(site.published))
    return "공개된 홈페이지에 달력이 없어요. 편집기에서 달력을 포함해 홈페이지를 업데이트해 주세요.";
  return "";
}

export function scheduleAccess(site: SiteRecord) {
  const restriction = scheduleRestriction(site);
  const full = (site.draft.schedule?.length ?? 0) >= MAX_EVENTS;
  const canSeeLive = liveSchedule(site);
  return {
    restriction,
    full,
    canSeeDraft: !restriction,
    canSeeLive,
    canAdd: !restriction && !full,
    canPublish: !restriction && canSeeLive,
  };
}

// A pending removal in the full editor must still be manageable while visitors see it.
export function scheduleRows(site:SiteRecord, purpose?: SchedulePurpose) {
  const drafts=site.draft.schedule??[];
  const live=site.status==="published" ? site.published?.schedule??[] : [];
  const published=new Map(live.map(e=>[e.id,e]));
  const rows=drafts.map(entry=>{
    const current=published.get(entry.id);
    published.delete(entry.id);
    const changed=!!current && (Object.keys({ ...current, ...entry }) as (keyof SiteEvent)[]).some((key) =>
      key === "bookingPlan" ? planKey(entry[key]) !== planKey(current[key]) : entry[key] !== current[key]);
    return {entry,live:current,changed,onlyPublic:false};
  });
  for (const entry of published.values()) rows.push({entry,live:entry,changed:false,onlyPublic:true});
  // Resolve draft/public pairs before filtering so a changed purpose never duplicates a row.
  return rows
    .filter(({ entry }) => !purpose || eventPurpose(entry) === purpose)
    .sort((a, b) => byDate(a.entry, b.entry));
}
