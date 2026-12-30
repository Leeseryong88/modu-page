"use client";
import { useState } from "react";
import { CalendarDays, CalendarCheck2, Pencil, Plus } from "lucide-react";
import { blankEvent, byDate, dateLabel, statuses, type SchedulePurpose } from "@/lib/schedule";
import { eventSchema, MAX_EVENTS, type SiteEvent } from "@/lib/site-structure";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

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

export function EventFields({
  item,
  setItem,
  compact = false,
  bookingOnly = false,
}: {
  item: SiteEvent;
  setItem: (item: SiteEvent) => void;
  compact?: boolean;
  bookingOnly?: boolean;
}) {
  const isBooking = item.bookingCapacity !== undefined;
  const [capacity, rememberCapacity] = useState(item.bookingCapacity ?? 1);
  function setPurpose(value: SchedulePurpose) {
    if ((value === "booking") === isBooking) return;
    const next = { ...item };
    if (value === "booking") {
      next.bookingCapacity = capacity;
      if (next.status === "notice") next.status = "open";
    } else {
      rememberCapacity(item.bookingCapacity || 1);
      delete next.bookingCapacity;
    }
    setItem(next);
  }
  const [expanded, setExpanded] = useState(Boolean(item.url || item.detail));
  const optional = (
    <>
      <label>
        {isBooking ? "상세 안내 링크 (선택)" : "신청·안내 링크 (선택)"}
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
          maxLength={300}
          value={item.detail}
          onChange={(e) => setItem({ ...item, detail: e.target.value })}
        />
      </label>
    </>
  );
  return (
    <>
      {!bookingOnly && (
        <SchedulePurposeButtons
          label="일정 용도"
          value={isBooking ? "booking" : "share"}
          onSelect={setPurpose}
        />
      )}
      {isBooking && (
        <div className="booking-capacity">
          <label>
            예약 정원 (명)
            <input
              type="number"
              min={1}
              max={999}
              required
              inputMode="numeric"
              value={item.bookingCapacity || ""}
              onChange={(e) => setItem({ ...item, bookingCapacity: Number(e.target.value) })}
            />
          </label>
          <p>신청한 인원만큼 자리를 확보해요. 예약 관리에서 확인 후 확정해 주세요.</p>
        </div>
      )}
      <label>
        일정 이름
        <input
          required
          maxLength={70}
          placeholder="예: 제주 프리다이빙 입문반"
          value={item.title}
          onChange={(e) => setItem({ ...item, title: e.target.value })}
        />
      </label>
      <div className="event-pair">
        <label>
          시작일
          <input
            type="date"
            required
            value={item.date}
            onChange={(e) => setItem({ ...item, date: e.target.value })}
          />
        </label>
        <label>
          종료일 (선택)
          <input
            type="date"
            min={item.date}
            value={item.until}
            onChange={(e) => setItem({ ...item, until: e.target.value })}
          />
        </label>
        <label>
          시작 시각 (선택)
          <input
            type="time"
            value={item.start}
            onChange={(e) => setItem({ ...item, start: e.target.value })}
          />
        </label>
        <label>
          종료 시각 (선택)
          <input type="time" value={item.end} onChange={(e) => setItem({ ...item, end: e.target.value })} />
        </label>
      </div>
      <label>
        장소
        <input
          maxLength={80}
          placeholder="예: 제주 서귀포 또는 온라인"
          value={item.place}
          onChange={(e) => setItem({ ...item, place: e.target.value })}
        />
      </label>
      <label>
        상태
        <select
          value={item.status}
          onChange={(e) => setItem({ ...item, status: e.target.value as SiteEvent["status"] })}
        >
          {Object.entries(statuses).map(([key, value]) => (
            <option key={key} value={key}>
              {isBooking && key === "open"
                ? "예약 가능"
                : isBooking && key === "notice"
                  ? "접수 중지"
                  : value}
            </option>
          ))}
        </select>
      </label>
      {compact ? (
        <details
          className="plan-optional"
          open={expanded}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          <summary>{isBooking ? "상세 설명과 안내 링크 (선택)" : "신청 링크와 상세 설명 (선택)"}</summary>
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
            {dateLabel(e)} · {e.bookingCapacity ? "예약 " + e.bookingCapacity + "명" : statuses[e.status]}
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
            const parsed = eventSchema.safeParse(item);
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
