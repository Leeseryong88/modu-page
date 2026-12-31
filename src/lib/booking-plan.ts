import type { SiteEvent } from "./site-structure";

export type BookingMode = "event" | "repeat" | "stay" | "slots";
export const modeNames = {
  event: "한 번 열리는 행사",
  repeat: "정기 수업",
  stay: "숙박 · 단독 예약",
  slots: "시간대 예약",
};
export const dayNames = [..."일월화수목금토"];
export const allDays = [1, 2, 3, 4, 5, 6, 0];

export function weekday(date: string) {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

export function daysBetween(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / 86400000;
}

export function plusDays(date: string, days: number) {
  const ms = Date.parse(date) + days * 86400000;
  if (!Number.isFinite(ms)) return "";
  const iso = new Date(ms).toISOString();
  return iso.length === 24 ? iso.slice(0, 10) : "";
}

export function dayRange(first: string, last: string) {
  const size = daysBetween(first, last) + 1;
  if (!(size > 0 && size <= 366)) return [];
  return Array.from({ length: size }, (_, i) => plusDays(first, i));
}

function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}
export function addMinutes(time: string, length: number) {
  const n = minutes(time) + length;
  return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
}
export function timesFor(event: SiteEvent) {
  const plan = event.bookingPlan;
  if (plan?.kind !== "slots") return [event.start];
  const count = Math.floor((minutes(event.end) - minutes(event.start)) / plan.minutes);
  if (!(count > 0 && count <= 96)) return [];
  return Array.from({ length: count }, (_, i) => addMinutes(event.start, i * plan.minutes));
}

export function onSchedule(event: SiteEvent, date: string) {
  if (date < event.date || date > (event.until || event.date)) return false;
  const plan = event.bookingPlan;
  if (!plan) return true;
  if (plan.excluded?.includes(date)) return false;
  return plan.kind === "stay" ? date < event.until : plan.weekdays.includes(weekday(date));
}

export function datesFor(event: SiteEvent) {
  if (!event.bookingPlan) return [event.date];
  return dayRange(event.date, event.until).filter((date) => onSchedule(event, date));
}

export function bookingSummary(event: SiteEvent) {
  const plan = event.bookingPlan;
  if (!plan) return "정원 " + event.bookingCapacity + "명";
  if (plan.kind === "stay") return "하루 한 팀 · 최대 " + event.bookingCapacity + "명";
  const days = plan.weekdays.length === 7 ? "매일" :
    "매주 " + allDays.filter((day) => plan.weekdays.includes(day)).map((day) => dayNames[day]).join("·");
  return plan.kind === "slots"
    ? days + " · " + plan.minutes + "분 단위 · 시간대별 " + event.bookingCapacity + "명"
    : days + " · 회차별 " + event.bookingCapacity + "명";
}

// Firestore can return the properties of a nested plan in a different order.
export function planKey(plan: SiteEvent["bookingPlan"]) {
  if (!plan) return "";
  return JSON.stringify([plan.kind, plan.kind === "slots" ? plan.minutes : null,
    plan.kind === "stay" ? null : [...plan.weekdays].sort(), [...(plan.excluded ?? [])].sort()]);
}
