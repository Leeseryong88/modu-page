"use client";
import type { SeatCounts } from "@/lib/booking-details";
import { useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { CalendarDays, Link2, ChevronLeft, ChevronRight, ArrowUpRight, List, Pencil } from "lucide-react";
import { byDate, dateLabel, dayInKorea, eventPurpose, includesDate, statuses } from "@/lib/schedule-dates";
import { availability, bookingKey } from "@/lib/booking-details";
import { bookingLabel, ReservationForm, useBookingSlots } from "./reservation-form";
import { type SiteEvent } from "@/lib/site-structure";
import { bookingSummary, datesFor, modeNames, onSchedule } from "@/lib/booking-plan";
import { calendarWeeks } from "@/lib/calendar-weeks";

export function MonthCalendar({
  month,
  day,
  events,
  select,
  onMonth,
  allowEmpty = false,
  today,
}: {
  month: string;
  day: string;
  events: SiteEvent[];
  select: (day: string, more: number) => void;
  onMonth: (month: string) => void;
  allowEmpty?: boolean;
  today?: string;
}) {
  const weeks = calendarWeeks(month, events);
  function changeMonth(delta: number) {
    const date = new Date(month + "-01T12:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + delta);
    onMonth(date.toISOString().slice(0, 7));
  }
  return (
    <>
      <div className="month-controls">
        <button aria-label="이전 달" onClick={() => changeMonth(-1)}>
          <ChevronLeft />
        </button>
        <strong aria-live="polite">
          {month.slice(0, 4)}년 {Number(month.slice(5))}월
        </strong>
        <button aria-label="다음 달" onClick={() => changeMonth(1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="month-grid">
        {[..."일월화수목금토"].map((s) => (
          <span key={s}>{s}</span>
        ))}
        {weeks.map(({ days, segments, rows }, week) => (
          <div className="month-week" key={week} style={{ "--rows": rows } as CSSProperties}>
            {days.map(({ date, titles, more }, column) => {
              if (!date) return <i key={column} className="month-pad" />;
              const count = titles.length;
              const label = allowEmpty && !count ? "일정 추가" : "일정 " + count + "개";
              return (
                <button
                  type="button"
                  key={column}
                  data-date={date}
                  disabled={!allowEmpty && !count}
                  aria-current={date === today ? "date" : undefined}
                  aria-label={[date, label, ...(more ? ["숨겨진 일정 " + more + "개 포함"] : []), ...titles].join(" · ")}
                  aria-pressed={day === date}
                  title={titles.join("\n") || undefined}
                  onClick={() => select(day === date ? "" : date, more)}
                >
                  <b>{Number(date.slice(-2))}</b>
                  {more > 0 && <small className="month-more">+{more}</small>}
                </button>
              );
            })}
            <div className="month-bars" aria-hidden="true">
              {segments.map(({ event, column, width, lane, before, after }) => (
                <div
                  key={event.id + ":" + column}
                  className="month-bar"
                  data-before={before}
                  data-after={after}
                  data-booking={!!event.bookingCapacity}
                  data-single={width === 1}
                  style={{ gridColumn: (column + 1) + " / span " + width, gridRow: lane + 1 }}
                >
                  {event.start && !before && <time>{event.start} </time>}
                  {event.title}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function subscribeLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

export function Schedule({
  entries,
  bookingSlug,
  previewSeats,
  siteName,
  startWithCalendar = false,
  previewDate,
  preferredPurpose = "share",
  shareUrl,
  addDate,
  anchor,
  inquiry,
  preview,
  edit,
  onInquiry,
}: {
  entries: SiteEvent[];
  bookingSlug?: string;
  previewSeats?: Readonly<SeatCounts>;
  siteName?: string;
  startWithCalendar?: boolean;
  previewDate?: string;
  shareUrl?: string;
  preferredPurpose?: "booking" | "share";
  addDate?: (date: string, purpose: "booking" | "share") => void;
  anchor: string;
  inquiry?: string;
  preview: boolean;
  edit?: () => void;
  onInquiry: (name: string) => void;
}) {
  const id = useId();
  const hasBooking = entries.some((entry) => eventPurpose(entry) === "booking");
  const hasShare = entries.some((entry) => eventPurpose(entry) === "share");
  const mixed = hasBooking && hasShare;
  const [tab, setTab] = useState<"booking" | "share">();
  const requested = useSyncExternalStore(
    subscribeLocation,
    () => new URLSearchParams(window.location.search).get("schedule"),
    () => null,
  );
  const initial = !preview && !edit && (requested === "booking" || requested === "share") ? requested : preferredPurpose;
  const purpose = mixed ? tab ?? initial : hasBooking ? "booking" : hasShare ? "share" : preferredPurpose;
  const events = entries.filter((entry) => eventPurpose(entry) === purpose).sort(byDate);
  const [booking, setBooking] = useState<SiteEvent>();
  const {
    slots: currentSlots,
    refresh,
    failed,
  } = useBookingSlots(!preview && events.some((e) => e.bookingCapacity) ? bookingSlug : undefined);
  // Use only the owner's aggregate counts in a booking preview. No guest
  // records, requests to the public endpoint or submissions are needed.
  const slots =
    preview && (previewSeats || events.some((e) => e.bookingPlan))
      ? Object.fromEntries(
          events
            .filter((e) => e.bookingCapacity)
            .map((e) => [e.id, availability(e, previewSeats?.[e.id] ?? 0)]),
        )
      : currentSlots;
  const [calendar, setCalendar] = useState(startWithCalendar);
  const [chosenMonth, setMonth] = useState(previewDate?.slice(0, 7) ?? "");
  const [day, setDay] = useState(previewDate ?? "");
  const resetDay = useRef<HTMLButtonElement>(null);
  const [demo, setDemo] = useState(false);
  const [share, setShare] = useState("");
  function switchTab(value: "booking" | "share") {
    if (value === purpose) return;
    setTab(value);
    setDay("");
    setMonth("");
    setShare("");
    setDemo(false);
    setBooking(undefined);
  }
  async function shareCalendar() {
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
    const target = new URL(shareUrl ?? (canonical || location.origin + location.pathname) + "#" + anchor, location.href);
    if (mixed) target.searchParams.set("schedule", purpose);
    const address = target.href;
    try {
      await navigator.clipboard.writeText(address);
      setShare("일정 링크를 복사했어요.");
    } catch {
      setShare(address);
    }
  }
  function firstMonth() {
    const today = dayInKorea();
    const first = events.find((e) => (e.until || e.date) >= today) ?? events.at(-1);
    if (first?.bookingPlan) {
      const dates = datesFor(first);
      return (dates.find((date) => date >= today) ?? dates.at(-1) ?? today).slice(0, 7);
    }
    const focus = first && includesDate(first, today) ? today : (first?.date ?? today);
    return focus.slice(0, 7);
  }
  const month = chosenMonth || (calendar ? firstMonth() : "");
  function openCalendar() {
    setMonth("");
    setDay("");
    setCalendar(true);
  }
  const shown = !calendar
    ? events
    : events.filter((e) =>
        day ? onSchedule(e, day) : e.bookingPlan ? datesFor(e).some((d) => d.startsWith(month)) :
          e.date <= month + "-31" && (e.until || e.date) >= month + "-01",
      );
  return (
    <section aria-label="일정 목록과 달력" className="schedule-block">
      {mixed && (
        <div className="event-tabs" role="tablist" aria-label="일정 종류">
          {(["share", "booking"] as const).map((value) => (
            <button
              key={value}
              id={id + value}
              type="button"
              role="tab"
              aria-selected={value === purpose}
              aria-controls={id}
              tabIndex={value === purpose ? 0 : -1}
              onClick={() => switchTab(value)}
              onKeyDown={(e) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
                e.preventDefault();
                const next = e.key === "Home" ? "share" : e.key === "End" || value === "share" ? "booking" : "share";
                switchTab(next);
                document.getElementById(id + next)?.focus();
              }}
            >
              {value === "share" ? "내 일정" : "예약하기"}
            </button>
          ))}
        </div>
      )}
      <div id={id} role={mixed ? "tabpanel" : undefined} aria-labelledby={mixed ? id + purpose : undefined}>
        <div className="event-nav">
          <button aria-pressed={!calendar} onClick={() => setCalendar(false)}>
            <List size={16} />
            목록
          </button>
          <button aria-pressed={calendar} onClick={openCalendar}>
            <CalendarDays size={16} />
            달력
          </button>
          {(!preview || shareUrl) && (
            <button className="manage-events" onClick={shareCalendar}>
              <Link2 size={16} />
              링크 복사
            </button>
          )}
          {edit && (
            <button className="manage-events" onClick={edit}>
              <Pencil size={15} />
              일정 관리
            </button>
          )}
        </div>
        {share && (
          <p role="status" className="event-zone">
            {share}
          </p>
        )}
        {calendar && (
          <>
            {addDate && <p className="event-zone">빈 날짜를 누르면 일정을 추가할 수 있어요.</p>}
            <MonthCalendar
              month={month}
              day={day}
              events={events}
              today={dayInKorea()}
              allowEmpty={!!addDate}
              select={(date, more) => {
                if (date && addDate && !events.some((event) => onSchedule(event, date))) {
                  setDay("");
                  addDate(date, mixed ? purpose : preferredPurpose);
                  return;
                }
                setDay(date);
                if (date && more && !edit && !addDate) {
                  requestAnimationFrame(() => {
                    resetDay.current?.focus({ preventScroll: true });
                    resetDay.current?.scrollIntoView({ block: "start" });
                  });
                }
              }}
              onMonth={(value) => {
                setMonth(value);
                setDay("");
              }}
            />
            {day && (
              <button ref={resetDay} className="month-reset" onClick={() => setDay("")}>
                이달 전체 일정 보기
              </button>
            )}
          </>
        )}
        <p className="event-zone" aria-live="polite">
          {calendar && day && <strong>{Number(day.slice(5, 7))}월 {Number(day.slice(8))}일 · </strong>}
          한국 시간 (KST) · {shown.length}개 일정
        </p>
        {!shown.length && (
          <p>
            {edit && !calendar
              ? "일정 관리에서 수업, 행사, 상담 가능일을 추가하세요."
              : "등록된 일정이 없습니다."}
          </p>
        )}
        {shown.map((e) => (
          <article key={e.id} className="event-row" data-path={"schedule." + e.id}>
            <div>
              <strong>{e.bookingPlan ? modeNames[e.bookingPlan.kind] : dateLabel(e)}</strong>
              {e.bookingPlan && <p>{dateLabel(e)}</p>}
              <p>
                {e.bookingPlan?.kind === "stay" ? "입실 " + e.start + " · 퇴실 " + e.end :
                  (e.start || "종일") + (e.end ? " – " + e.end : "")}
              </p>
            </div>
            <div>
              <span className={`event-status status-${e.status}`}>
                {e.bookingCapacity ? bookingLabel(e, slots?.[e.id]) : statuses[e.status]}
              </span>
              <h3>{e.title}</h3>
              {e.bookingPlan && <p>{bookingSummary(e)}</p>}
              {e.place && <p>{e.place}</p>}
              {e.detail && <p className="preserve-lines">{e.detail}</p>}
            </div>
            {e.bookingCapacity ? (
              <div className="booking-links">
                {failed && e.status === "open" ? (
                  <button type="button" onClick={refresh}>
                    남은 자리 다시 확인
                  </button>
                ) : (
                  e.status === "open" &&
                  (!slots || (slots[e.id]?.state === "open" && slots[e.id]?.eventKey === bookingKey(e))) && (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      disabled={!slots?.[e.id] || (preview ? !e.bookingPlan || !!edit : !bookingSlug)}
                      onClick={() => {
                        setBooking(e);
                        refresh();
                      }}
                    >
                      {!preview && !slots ? "확인 중…" : e.bookingPlan?.kind === "stay" ? "숙박일 선택" :
                        e.bookingPlan?.kind === "slots" ? "시간 선택" : e.bookingPlan ? "수업일 선택" : "예약 신청"}
                      <ArrowUpRight size={16} aria-hidden />
                    </button>
                  )
                )}
                {slots && (!slots[e.id] || slots[e.id].eventKey !== bookingKey(e)) && (
                  <button type="button" onClick={() => location.reload()}>
                    변경된 일정 보기
                  </button>
                )}
                {e.url && !preview && (
                  <a href={e.url} target="_blank" rel="noopener noreferrer">
                    상세 안내
                    <ArrowUpRight size={16} aria-hidden />
                  </a>
                )}
              </div>
            ) : (
              e.status !== "closed" &&
              (e.url ? (
                preview ? (
                  <button onClick={() => setDemo(true)}>
                    링크 미리보기 <ArrowUpRight size={16} />
                  </button>
                ) : (
                  <a href={e.url} target="_blank" rel="noopener noreferrer">
                    {e.status === "open" ? "신청하기" : "자세히 보기"} <ArrowUpRight size={16} />
                  </a>
                )
              ) : (
                inquiry &&
                e.status === "open" && (
                  <a
                    href={"#" + inquiry}
                    onClick={() => onInquiry(dateLabel(e) + (e.start ? " " + e.start : "") + " · " + e.title)}
                  >
                    일정 문의 <ArrowUpRight size={16} />
                  </a>
                )
              ))
            )}
          </article>
        ))}
        {booking && (bookingSlug || preview) && (
          <ReservationForm
            slug={preview ? undefined : bookingSlug}
            initialDay={calendar ? day : ""}
            siteName={siteName ?? ""}
            event={booking}
            slot={slots?.[booking.id]}
            refresh={refresh}
            close={() => setBooking(undefined)}
          />
        )}
        {demo && <p role="status">미리보기에서는 외부 안내 페이지로 이동하지 않아요.</p>}
      </div>
    </section>
  );
}
