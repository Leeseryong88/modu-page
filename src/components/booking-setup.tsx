"use client";
import { useState } from "react";
import { CalendarCheck, CalendarRange, BedDouble, Clock3, Check, X } from "lucide-react";
import { allDays, bookingSummary, dayNames, datesFor, modeNames, plusDays, timesFor, weekday, type BookingMode } from "@/lib/booking-plan";
import { dayInKorea, moveEvent } from "@/lib/schedule";
import type { SiteEvent } from "@/lib/site-structure";

type Props = { item: SiteEvent; setItem: (item: SiteEvent) => void };
const options = [
  { id: "event", icon: CalendarCheck, example: "투어 · 특강", hint: "정해진 일정에 한 번 모집" },
  { id: "repeat", icon: CalendarRange, example: "요가 · 정기 모임", hint: "요일별로 같은 시간에 모집" },
  { id: "stay", icon: BedDouble, example: "숙소 · 독채", hint: "입실부터 퇴실까지 한 팀" },
  { id: "slots", icon: Clock3, example: "미용실 · 상담", hint: "영업시간을 나눠서 예약" },
] as const;

export function BookingSetup({ item, setItem }: Props) {
  const mode = item.bookingPlan?.kind ?? "event";
  const [settings, remember] = useState<Partial<Record<BookingMode, SiteEvent>>>({});
  function choose(next: BookingMode) {
    if (next === mode) return;
    remember({ ...settings, [mode]: item });
    const date = item.date || dayInKorea();
    const saved = settings[next];
    const updated = { ...item, date, until: "", start: "", end: "" };
    delete updated.bookingPlan;
    if (saved) {
      const { date, until, start, end, bookingCapacity, bookingPlan } = saved;
      setItem({ ...updated, date, until, start, end, bookingCapacity, ...(bookingPlan && { bookingPlan }) });
      return;
    }
    if (next !== "event") {
      updated.until = plusDays(date, next === "stay" ? 28 : 27);
      updated.start = next === "stay" ? "15:00" : "10:00";
      updated.end = next === "slots" ? "18:00" : "11:00";
      updated.bookingPlan = next === "stay" ? { kind: next } :
        next === "repeat" ? { kind: next, weekdays: [weekday(date)] } :
        { kind: next, weekdays: allDays, minutes: 60 };
      if (next === "slots") updated.bookingCapacity = 1;
      if (next === "stay") updated.bookingCapacity = 2;
    }
    setItem(updated);
  }
  return (
    <>
      <div className="booking-kinds" role="group" aria-label="예약 방식">
        <strong>어떻게 예약을 받으시나요?</strong>
        <div>
          {options.map(({ id, icon: Icon, example, hint }) => (
            <button type="button" key={id} aria-pressed={mode === id} onClick={() => choose(id)}>
              <span><Icon size={18} aria-hidden />{mode === id && <Check size={16} aria-hidden />}</span>
              <b>{modeNames[id]}</b>
              <small>{example}</small>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="booking-capacity">
        <label>
          {mode === "stay" ? "최대 숙박 인원" : mode === "repeat" ? "회차별 정원" : mode === "slots" ? "시간대별 정원" : "예약 정원 (명)"}
          <input type="number" min={1} max={999} required inputMode="numeric" value={item.bookingCapacity || ""}
            onChange={(e) => setItem({ ...item, bookingCapacity: Number(e.target.value) })} />
        </label>
        <p>{{
          event: "여러 날의 투어도 일정 전체에 한 번만 신청받아요.",
          repeat: "방문자가 원하는 수업 날짜를 고르면 해당 회차에서만 자리가 줄어요.",
          stay: "객실 하나당 일정 하나를 만드세요. 인원에 관계없이 같은 밤에 두 팀을 받지 않아요.",
          slots: "한 명씩 받으면 1로 설정하세요. 담당자별로 일정을 따로 만들면 각자 예약을 받을 수 있어요.",
        }[mode]}</p>
      </div>
    </>
  );
}

export function BookingTiming({ item, setItem }: Props) {
  const plan = item.bookingPlan!;
  const stay = plan.kind === "stay";
  const [closed, setClosed] = useState("");
  const dates = datesFor(item);
  const excluded = plan.excluded ?? [];
  const limit = stay ? plusDays(item.until, -1) : item.until;
  function exceptions(days: string[]) {
    setItem({ ...item, bookingPlan: { ...plan, excluded: days.sort() } });
    setClosed("");
  }
  function setStart(date: string) {
    const next = moveEvent(item, date);
    const updated = next.bookingPlan;
    if (date && updated && updated.kind !== "stay" && updated.weekdays.length === 1 &&
        updated.weekdays[0] === weekday(item.date)) {
      next.bookingPlan = { ...updated, weekdays: [weekday(date)] };
    }
    setItem(next);
  }
  function setUntil(until: string) {
    setItem({ ...item, until });
  }
  return (
    <div className="event-timing booking-timing">
      <div className="event-pair">
        <label>{stay ? "첫 입실 가능일" : "운영 시작일"}
          <input type="date" required value={item.date} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>{stay ? "마지막 퇴실일" : "운영 종료일"}
          <input type="date" required min={stay ? plusDays(item.date, 1) : item.date} max={plusDays(item.date, 365)}
            value={item.until} onChange={(e) => setUntil(e.target.value)} />
        </label>
      </div>
      <div className="timing-choices" role="group" aria-label="운영 기간">
        {!stay && <button type="button" onClick={() => setUntil(item.date)}>하루</button>}
        {[4, 12, 26].map((weeks) => {
          const end = plusDays(item.date, 7 * weeks - (stay ? 0 : 1));
          return <button key={weeks} type="button" aria-pressed={end === item.until} onClick={() => setUntil(end)}>{weeks}주</button>;
        })}
        <button type="button" onClick={() => setUntil(plusDays(item.date, 365))}>1년</button>
      </div>
      {plan.kind !== "stay" && (
        <div className="booking-week" role="group" aria-label="운영 요일">
          <div><b>운영 요일</b>
            <button type="button" onClick={() => setItem({ ...item, bookingPlan: { ...plan, weekdays: allDays.slice(0, 5) } })}>평일</button>
            <button type="button" onClick={() => setItem({ ...item, bookingPlan: { ...plan, weekdays: allDays } })}>매일</button>
          </div>
          <div className="timing-choices">
            {allDays.map((day) => {
              const checked = plan.weekdays.includes(day);
              return <button key={day} type="button" aria-label={dayNames[day] + "요일"} aria-pressed={checked}
                onClick={() => setItem({ ...item, bookingPlan: { ...plan,
                  weekdays: checked ? plan.weekdays.filter((d) => d !== day) : [...plan.weekdays, day] } })}>
                {dayNames[day]}
              </button>;
            })}
          </div>
        </div>
      )}
      <div className="event-pair">
        <label>{stay ? "입실 시각" : plan.kind === "slots" ? "영업 시작" : "수업 시작"}
          <input type="time" required value={item.start} onChange={(e) => setItem({ ...item, start: e.target.value })} />
        </label>
        <label>{stay ? "퇴실 시각" : plan.kind === "slots" ? "영업 종료" : "수업 종료"}
          <input type="time" required value={item.end} onChange={(e) => setItem({ ...item, end: e.target.value })} />
        </label>
      </div>
      {plan.kind === "slots" && <label>예약 한 건의 소요 시간
        <select value={plan.minutes} onChange={(e) => setItem({ ...item, bookingPlan: { ...plan, minutes: Number(e.target.value) } })}>
          {[15, 20, 30, 45, 60, 90, 120, 150, 180, 240].map((n) => <option key={n} value={n}>{n}분</option>)}
        </select>
      </label>}
      <details className="booking-skip">
        <summary>쉬는 날 지정 {excluded.length ? " · " + excluded.length + "일" : "(선택)"}</summary>
        <div>
          <input aria-label="쉬는 날" type="date" value={closed} min={item.date} max={limit} onChange={(e) => setClosed(e.target.value)} />
          <button type="button" disabled={!closed || closed < item.date || closed > limit || excluded.includes(closed) || excluded.length >= 60}
            onClick={() => exceptions([...excluded, closed])}>추가</button>
        </div>
        <div>{excluded.map((date) => <button key={date} type="button" aria-label={date + " 제외 해제"}
          onClick={() => exceptions(excluded.filter((d) => d !== date))}>{date}<X size={14} /></button>)}</div>
      </details>
      <div className="booking-recap" role="status">
        <b>{bookingSummary(item)}</b>
        {dates.length ? stay ? dates.length + "박 운영 · 퇴실일에 다음 팀 입실 가능" :
          plan.kind === "slots" ? dates.length + "일 운영 · 하루 " + timesFor(item).length + "개 시간대" :
          "총 " + dates.length + "회 · 첫 수업 " + dates[0].replaceAll("-", ".") :
          "기간과 운영일을 확인해 주세요."}
      </div>
    </div>
  );
}
