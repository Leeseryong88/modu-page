"use client";
import { useState } from "react";
import { CalendarDays, Link2, ChevronLeft, ChevronRight, ArrowUpRight, List, Pencil } from "lucide-react";
import { byDate, dateLabel, dayInKorea, includesDate, statuses } from "@/lib/schedule-dates";
import { availability, bookingKey } from "@/lib/booking-details";
import { bookingLabel, ReservationForm, useBookingSlots } from "./reservation-form";
import { type SiteEvent } from "@/lib/site-structure";

const pad = (n: number) => String(n).padStart(2, "0");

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
  select: (day: string) => void;
  onMonth: (month: string) => void;
  allowEmpty?: boolean;
  today?: string;
}) {
  const firstDay = new Date(month + "-01T12:00:00Z");
  const lastDay = new Date(Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth() + 1, 0)).getUTCDate();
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
        {Array.from({ length: firstDay.getUTCDay() }, (_, i) => (
          <i key={i} />
        ))}
        {Array.from({ length: lastDay }, (_, i) => {
          const date = month + "-" + pad(i + 1);
          const count = events.filter((e) => includesDate(e, date)).length;
          return (
            <button
              key={date}
              data-date={date}
              disabled={!allowEmpty && !count}
              aria-current={date === today ? "date" : undefined}
              aria-label={`${month.slice(0, 4)}. ${Number(month.slice(5))}. ${i + 1}. · ${allowEmpty && !count ? "일정 추가" : "일정 " + count + "개"}`}
              aria-pressed={day === date}
              onClick={() => select(day === date ? "" : date)}
            >
              {i + 1}
              {count > 0 && <i />}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function Schedule({
  entries,
  bookingSlug,
  previewSeats,
  siteName,
  startWithCalendar = false,
  previewDate,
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
  previewSeats?: Readonly<Record<string, number>>;
  siteName?: string;
  startWithCalendar?: boolean;
  previewDate?: string;
  shareUrl?: string;
  addDate?: (date: string) => void;
  anchor: string;
  inquiry?: string;
  preview: boolean;
  edit?: () => void;
  onInquiry: (name: string) => void;
}) {
  const events = [...entries].sort(byDate);
  const [booking, setBooking] = useState<SiteEvent>();
  const {
    slots: currentSlots,
    refresh,
    failed,
  } = useBookingSlots(!preview && events.some((e) => e.bookingCapacity) ? bookingSlug : undefined);
  // Use only the owner's aggregate counts in a booking preview. No guest
  // records, requests to the public endpoint or submissions are needed.
  const slots =
    preview && previewSeats
      ? Object.fromEntries(
          events
            .filter((e) => e.bookingCapacity)
            .map((e) => [e.id, availability(e, previewSeats[e.id] ?? 0)]),
        )
      : currentSlots;
  const [calendar, setCalendar] = useState(startWithCalendar);
  const [chosenMonth, setMonth] = useState(previewDate?.slice(0, 7) ?? "");
  const [day, setDay] = useState(previewDate ?? "");
  const [demo, setDemo] = useState(false);
  const [share, setShare] = useState("");
  async function shareCalendar() {
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
    const address = shareUrl ?? (canonical || location.origin + location.pathname) + "#" + anchor;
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
        day ? includesDate(e, day) : e.date <= month + "-31" && (e.until || e.date) >= month + "-01",
      );
  return (
    <section aria-label="일정 목록과 달력" className="schedule-block">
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
            allowEmpty={!!addDate}
            select={(date) => {
              if (date && addDate && !events.some((event) => includesDate(event, date))) {
                setDay("");
                addDate(date);
              } else setDay(date);
            }}
            onMonth={(value) => {
              setMonth(value);
              setDay("");
            }}
          />
          {day && (
            <button className="month-reset" onClick={() => setDay("")}>
              이달 전체 일정 보기
            </button>
          )}
        </>
      )}
      <p className="event-zone">한국 시간 (KST) · {shown.length}개 일정</p>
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
            <strong>{dateLabel(e)}</strong>
            <p>
              {e.start || "종일"}
              {e.end && " – " + e.end}
            </p>
          </div>
          <div>
            <span className={`event-status status-${e.status}`}>
              {e.bookingCapacity ? bookingLabel(e, slots?.[e.id]) : statuses[e.status]}
            </span>
            <h3>{e.title}</h3>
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
                    disabled={preview || !bookingSlug || !slots?.[e.id]}
                    onClick={() => {
                      setBooking(e);
                      refresh();
                    }}
                  >
                    {preview || slots ? "예약 신청" : "확인 중…"}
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
      {booking && bookingSlug && !preview && (
        <ReservationForm
          slug={bookingSlug}
          siteName={siteName ?? ""}
          event={booking}
          slot={slots?.[booking.id]}
          refresh={refresh}
          close={() => setBooking(undefined)}
        />
      )}
      {demo && <p role="status">미리보기에서는 외부 신청 페이지로 이동하지 않아요.</p>}
    </section>
  );
}
