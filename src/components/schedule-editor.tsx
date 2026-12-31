"use client";
import { useState } from "react";
import { CalendarDays, CalendarCheck2, Pencil, Plus } from "lucide-react";
import { blankEvent, byDate, dateLabel, dayInKorea, moveEvent, shiftDate, statuses, submittedEvent, withDuration, type SchedulePurpose } from "@/lib/schedule";
import { eventSchema, MAX_EVENTS, type SiteEvent } from "@/lib/site-structure";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

import { BookingSetup, BookingTiming } from "./booking-setup";
import { modeNames } from "@/lib/booking-plan";
import "./schedule-purpose.css";

export function SchedulePurposeButtons({
  label,
  value,
  onSelect,
  disabled,
}: {
  label: string;
  value: SchedulePurpose;
  onSelect: (value: SchedulePurpose) => void;
  disabled?: boolean;
}) {
  return (
    <div className="schedule-purpose" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={value === "share"}
          onClick={() => onSelect("share")}
        >
          <CalendarDays size={16} aria-hidden />내 일정 공유
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={value === "booking"}
          onClick={() => onSelect("booking")}
        >
          <CalendarCheck2 size={16} aria-hidden />
          예약 받기
        </button>
      </div>
    </div>
  );
}

function EventTiming({ item, setItem }: { item: SiteEvent; setItem: (item: SiteEvent) => void }) {
  const today = dayInKorea();
  const tomorrow = shiftDate(today, 1);
  const [manualRange, setManualRange] = useState(!!item.until);
  const multiple = manualRange || !!item.until;
  const timed = !!(item.start || item.end);
  const [duration, setDuration] = useState<number>();
  function updateTime(start: string) {
    const next = { ...item, start, end: start ? item.end : "", until: !start && duration ? "" : item.until };
    setItem(duration && start ? withDuration(next, duration) : next);
  }
  return (
    <div className="event-timing">
      <div className="timing-choices" role="group" aria-label="날짜 빠른 선택">
        <button type="button" aria-pressed={item.date === today} onClick={() => setItem(moveEvent(item, today))}>오늘</button>
        <button type="button" aria-pressed={item.date === tomorrow} onClick={() => setItem(moveEvent(item, tomorrow))}>내일</button>
        <button type="button" aria-pressed={multiple} onClick={() => {
          setDuration(undefined);
          setManualRange(!multiple);
          const date = item.date || today;
          setItem({ ...item, date, until: multiple ? "" : shiftDate(date, 1) });
        }}>여러 날</button>
      </div>
      <div className="event-pair">
        <label>
          시작일
          <input type="date" required max="9999-12-31" value={item.date} onChange={(e) => setItem(moveEvent(item, e.target.value))} />
        </label>
        {multiple && (
          <label>
            종료일
            <input type="date" min={item.date} max="9999-12-31" required value={item.until}
              onChange={(e) => { setManualRange(true); setDuration(undefined); setItem({ ...item, until: e.target.value }); }} />
          </label>
        )}
      </div>
      <div className="event-pair">
        <label>
          시작 시각 (선택)
          <input type="time" value={item.start} onChange={(e) => updateTime(e.target.value)} />
        </label>
        <label>
          종료 시각 (선택)
          <input type="time" value={item.end}
            onChange={(e) => { setDuration(undefined); setItem({ ...item, end: e.target.value }); }} />
        </label>
      </div>
      <div className="timing-choices" role="group" aria-label="소요 시간">
        <button type="button" aria-pressed={!timed} onClick={() => {
          setDuration(undefined);
          setItem({ ...item, start: "", end: "", until: duration ? "" : item.until });
        }}>종일</button>
        {(!multiple || duration) && [30, 60, 90, 120].map((minutes) => (
          <button key={minutes} type="button" disabled={!item.date || !item.start}
            aria-pressed={duration === minutes} onClick={() => {
              setDuration(minutes);
              setItem(withDuration(item, minutes));
            }}>
            {minutes % 60 ? minutes + "분" : minutes / 60 + "시간"}
          </button>
        ))}
      </div>
      {!timed && <p>시각을 비워 두면 종일 일정으로 표시돼요.</p>}
    </div>
  );
}

export function EventFields({
  item,
  setItem,
  compact = false,
  purposeLocked = false,
}: {
  item: SiteEvent;
  setItem: (item: SiteEvent) => void;
  compact?: boolean;
  purposeLocked?: boolean;
}) {
  const isBooking = item.bookingCapacity !== undefined;
  const [bookingStatus, rememberBookingStatus] = useState<SiteEvent["status"]>(isBooking ? item.status : "open");
  const [savedPlan, rememberPlan] = useState(item.bookingPlan);
  const [capacity, rememberCapacity] = useState(item.bookingCapacity ?? 1);
  function setPurpose(value: SchedulePurpose) {
    if ((value === "booking") === isBooking) return;
    const next = { ...item };
    if (value === "booking") {
      next.bookingCapacity = capacity;
      if (savedPlan) next.bookingPlan = savedPlan;
      next.status = bookingStatus;
    } else {
      rememberBookingStatus(item.status);
      rememberCapacity(item.bookingCapacity || 1);
      rememberPlan(item.bookingPlan);
      delete next.bookingPlan;
      delete next.bookingCapacity;
      next.status = "notice";
    }
    setItem(next);
  }
  const [expanded, setExpanded] = useState(Boolean(item.url || item.detail));
  const optional = (
    <>
      <label>
        안내 링크 (선택)
        <input
          type="url"
          maxLength={500}
          value={item.url}
          placeholder="https://"
          onChange={(e) => setItem({ ...item, url: e.target.value })}
        />
      </label>
      <label>
        상세 설명
        <textarea
          rows={2}
          placeholder={isBooking ? "준비물, 예약 변경 방법 등을 적어 주세요." : "방문 방법이나 참고할 내용을 적어 주세요."}
          maxLength={300}
          value={item.detail}
          onChange={(e) => setItem({ ...item, detail: e.target.value })}
        />
      </label>
    </>
  );
  return (
    <>
      {!purposeLocked && (
        <SchedulePurposeButtons
          label="일정 용도"
          value={isBooking ? "booking" : "share"}
          onSelect={setPurpose}
        />
      )}
      {isBooking && <BookingSetup item={item} setItem={setItem} />}
      <label>
        일정 이름
        <input
          required
          maxLength={70}
          placeholder={isBooking ? {
            event: "예: 도심 야경 투어, 주말 특강", repeat: "예: 아침 요가, 수요 도예 수업",
            stay: "예: 바다 전망 201호", slots: "예: 지민 디자이너 커트, 개인 상담",
          }[item.bookingPlan?.kind ?? "event"] : "예: 신작 전시, 정기 모임, 휴무일"}
          value={item.title}
          onChange={(e) => setItem({ ...item, title: e.target.value })}
        />
      </label>
      {item.bookingPlan ? <BookingTiming item={item} setItem={setItem} /> : <EventTiming item={item} setItem={setItem} />}
      <label>
        장소
        <input
          maxLength={80}
          placeholder="예: 2층 세미나실 또는 온라인"
          value={item.place}
          onChange={(e) => setItem({ ...item, place: e.target.value })}
        />
      </label>
      {isBooking && (
        <label>
          예약 상태
          <select value={item.status} onChange={(e) => setItem({ ...item, status: e.target.value as SiteEvent["status"] })}>
            <option value="open">예약 가능</option>
            <option value="closed">마감</option>
            <option value="notice">접수 중지</option>
          </select>
        </label>
      )}
      {compact ? (
        <details
          className="plan-optional"
          open={expanded}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          <summary>안내 링크와 상세 설명 (선택)</summary>
          {optional}
        </details>
      ) : (
        optional
      )}
    </>
  );
}

type ScheduleProps = {
  entries: SiteEvent[];
  purpose?: SchedulePurpose;
  disabled: boolean;
  onChange: (events: SiteEvent[]) => void;
};

export function ScheduleEditor(props: ScheduleProps) {
  const { entries, disabled } = props;
  const [item, open] = useState<SiteEvent>();
  return (
    <div className="schedule-builder">
      <button
        className="builder-add"
        data-field="addEvent"
        data-open-on-edit="true"
        disabled={disabled || entries.length >= MAX_EVENTS}
        onClick={() => open(blankEvent(undefined, props.purpose))}
      >
        <Plus size={17} /> 일정 추가 ({entries.length}/{MAX_EVENTS})
      </button>
      {[...entries].sort(byDate).map((e) => (
        <button
          key={e.id}
          data-field={"schedule." + e.id}
          data-open-on-edit="true"
          disabled={disabled}
          onClick={() => open(e)}
        >
          <span>
            {dateLabel(e)} · {e.bookingCapacity ? modeNames[e.bookingPlan?.kind ?? "event"] + " · " + e.bookingCapacity + "명" : statuses[e.status]}
          </span>
          <strong>{e.title}</strong>
          <Pencil size={15} />
        </button>
      ))}
      {item && <ScheduleItemDialog {...props} initial={item} close={() => open(undefined)} />}
    </div>
  );
}

// Both the date on the slide and the sidebar use the same event form.
// The draft changes only when the owner submits a valid event.
export function ScheduleItemDialog({
  entries,
  disabled,
  onChange,
  initial,
  close,
}: ScheduleProps & { initial: SiteEvent; close: () => void }) {
  const [item, setItem] = useState(initial);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const exists = entries.some((e) => e.id === item.id);
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent className="event-dialog">
        <DialogTitle>{exists ? "일정 수정" : "새 일정"}</DialogTitle>
        <DialogDescription>
          한국 시간 기준입니다. 사이트를 공개하거나 업데이트하면 방문자에게 보여요.
        </DialogDescription>
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            if (deleting || disabled) return;
            const parsed = eventSchema.safeParse(submittedEvent(item));
            if (!parsed.success) {
              setError(parsed.error.issues[0].message);
              return;
            }
            onChange(
              exists
                ? entries.map((entry) => (entry.id === item.id ? parsed.data : entry))
                : [...entries, parsed.data],
            );
            close();
          }}
        >
          <fieldset disabled={disabled || deleting}>
            <EventFields compact={item.bookingCapacity !== undefined} item={item} setItem={setItem} />
          </fieldset>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          {deleting ? (
            <div className="dialog-actions">
              <span>초안에서 삭제할까요?</span>
              <Button type="button" variant="outline" onClick={() => setDeleting(false)}>
                취소
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  onChange(entries.filter((row) => row.id !== item.id));
                  close();
                }}
              >
                삭제 확인
              </Button>
            </div>
          ) : (
            <div className="dialog-actions">
              {exists && (
                <Button type="button" variant="ghost" onClick={() => setDeleting(true)}>
                  삭제
                </Button>
              )}
              <Button type="button" variant="outline" onClick={close}>
                취소
              </Button>
              <Button type="submit" disabled={disabled}>
                초안에 적용
              </Button>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
