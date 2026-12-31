"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { SiteEvent } from "@/lib/site-structure";
import { dayNames, dayRange, daysBetween, onSchedule, plusDays, timesFor, weekday } from "@/lib/booking-plan";
import { bookingStarted, type Choice, type Usage } from "@/lib/booking-details";
import { dayInKorea } from "@/lib/schedule-dates";

export function choiceForDay(e: SiteEvent, date: string, start?: string): Choice {
  if (e.bookingPlan?.kind === "stay") return { date, until: plusDays(date, 1) };
  if (e.bookingPlan?.kind === "slots") return { date, start };
  return { date };
}
const printable = (d: string) => d.slice(5).replace("-", ".");
function shiftMonth(month: string, delta: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

export function BookingPicker({ event, taken, choice, onChange, inspect = false }: {
  event: SiteEvent;
  taken: Usage;
  choice: Choice;
  onChange: (value: Choice) => void;
  inspect?: boolean;
}) {
  const plan = event.bookingPlan!;
  const stay = plan.kind === "stay";
  const timed = plan.kind === "slots";
  const capacity = event.bookingCapacity!;
  const [checkout, chooseEnd] = useState(false);
  const [month, changeMonth] = useState(choice.date.slice(0, 7));
  const first = month + "-01";
  const last = plusDays(shiftMonth(month, 1) + "-01", -1);
  const today = dayInKorea();
  const times = timesFor(event);
  const nights = checkout ? dayRange(choice.date, event.until) : [];
  const latest = nights.find((day) => !onSchedule(event, day) || taken[day]) ?? event.until;
  function free(day: string, time: string) {
    if (!onSchedule(event, day) || event.status !== "open" || day < today ||
      (day === today && bookingStarted({ date: day, start: time }))) return 0;
    if (stay) return taken[day] ? 0 : capacity;
    return Math.max(0, capacity - (taken[timed ? day + "T" + time : day] ?? 0));
  }
  function pick(date: string) {
    if (checkout) {
      onChange({ ...choice, until: date });
      chooseEnd(false);
      return;
    }
    onChange(choiceForDay(event, date));
    if (stay && !inspect) chooseEnd(true);
  }
  const label = stay ? "숙박" : timed ? "시간대" : "수업";
  return (
    <div className="bp-picker" role="group" aria-label={label + (inspect ? " 예약 현황" : " 선택")}>
      {stay && !inspect && (
        <div className="bp-range">
          <button type="button" aria-pressed={!checkout} onClick={() => {
            chooseEnd(false);
            changeMonth(choice.date.slice(0, 7));
          }}>입실 <b>{printable(choice.date)}</b></button>
          <span>{daysBetween(choice.date, choice.until!)}박</span>
          <button type="button" aria-pressed={checkout} onClick={() => {
            chooseEnd(true);
            changeMonth(choice.until!.slice(0, 7));
          }}>퇴실 <b>{printable(choice.until!)}</b></button>
        </div>
      )}
      <div className="bp-head">
        <button type="button" aria-label="예약 이전 달" disabled={first <= event.date}
          onClick={() => changeMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
        <b>{month.slice(0, 4)}년 {Number(month.slice(5))}월</b>
        <button type="button" aria-label="예약 다음 달" disabled={last >= event.until}
          onClick={() => changeMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
      </div>
      <div className="bp-days">
        {dayNames.map((name) => <span key={name}>{name}</span>)}
        {dayRange(first, last).map((date, i) => {
          const offered = onSchedule(event, date);
          const available = offered && times.some((time) => free(date, time) > 0);
          const enabled = inspect ? offered : checkout ? date > choice.date && date <= latest : available;
          const selected = date === choice.date || (stay && !inspect && date === choice.until);
          const booked = stay ? !!taken[date] : timed
            ? times.some((time) => !!taken[date + "T" + time]) : !!taken[date];
          const info = !offered ? "" : inspect && booked ? "예약 있음" : available ? "예약 가능" : "예약 불가";
          return (
            <button type="button" key={date} style={i ? undefined : { gridColumnStart: weekday(date) + 1 }}
              disabled={!enabled} aria-pressed={selected} data-held={inspect && booked}
              data-range={!inspect && stay && date > choice.date && date < choice.until!}
              aria-label={date + " " + (checkout && enabled ? "퇴실 가능" : info)}
              onClick={() => pick(date)}>
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="bp-guide">
        {inspect ? "밑줄은 신청이 있는 날이에요. 날짜를 눌러 현황을 확인하세요." :
          checkout ? "퇴실일을 선택하세요. 예약된 밤을 넘길 수 없어요." :
          stay ? "입실일과 퇴실일을 차례로 선택하세요." : "진한 날짜만 예약할 수 있어요."}
      </div>
      {timed ? (
        <>
          <strong>{printable(choice.date)} · {inspect ? "시간대별 신청 인원" : "시작 시간 선택"} · {plan.minutes}분</strong>
          <div className="bp-times">
            {times.map((time) => {
              const remaining = free(choice.date, time);
              const count = taken[choice.date + "T" + time] ?? 0;
              return inspect ? (
                <span key={time} data-held={!!count}>{time}<small>{count} / {capacity}명</small></span>
              ) : (
                <button type="button" key={time} disabled={!remaining} aria-pressed={time === choice.start}
                  onClick={() => onChange({ date: choice.date, start: time })}>
                  {time}<small>{remaining ? remaining + "명 가능" : "마감"}</small>
                </button>
              );
            })}
          </div>
        </>
      ) : inspect && (
        <strong>{printable(choice.date)} · {stay
          ? taken[choice.date] ? "예약 1팀 · " + taken[choice.date] + "명 숙박" : "신청 없음"
          : "신청 " + (taken[choice.date] || 0) + " / " + capacity + "명"}</strong>
      )}
    </div>
  );
}
