"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { blankEvent, byDate, dateLabel, statuses } from "@/lib/schedule";
import { eventSchema, MAX_EVENTS, type SiteEvent } from "@/lib/site-structure";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

export function EventFields({
  item,
  setItem,
  compact = false,
}: {
  item: SiteEvent;
  setItem: (item: SiteEvent) => void;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(Boolean(item.url || item.detail));
  const optional = (
    <>
      <label>
        신청·안내 링크 (선택)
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
              {value}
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
          <summary>신청 링크와 상세 설명 (선택)</summary>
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
        onClick={() => open(blankEvent())}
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
            {dateLabel(e)} · {statuses[e.status]}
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
            <EventFields item={item} setItem={setItem} />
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
