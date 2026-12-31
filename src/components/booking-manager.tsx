"use client";

import { useEffect, useState } from "react";
import {
  CalendarCheck2,
  CalendarPlus,
  Check,
  ChevronRight,
  Copy,
  Eye,
  Inbox,
  Pencil,
  Phone,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useSite } from "@/hooks/use-site";
import { api, ApiError } from "@/lib/api-client";
import {
  bookingLabels,
  type Booking,
  type BookingPage,
  type BookingStatus,
  type BookingChange,
} from "@/lib/bookings";
import { availability, mayDeleteBooking, type BookingDate, type Usage } from "@/lib/booking-details";
import { bookingSummary, datesFor, daysBetween, modeNames, type BookingMode } from "@/lib/booking-plan";
import { dayInKorea } from "@/lib/schedule-dates";
import type { SiteEvent } from "@/lib/site-structure";
import { BookingPicker, choiceForDay } from "./booking-picker";
import { blankEvent, copyEvent, scheduleAccess, scheduleRows, type ScheduleChange } from "@/lib/schedule";
import type { SiteRecord } from "@/lib/schema";
import { ManagementFrame } from "./management-frame";
import { CalendarNotice, EventDialog, type Operation } from "./schedule-manager";
import { SchedulePreview } from "./schedule-preview";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";
import "./booking-manager.css";

function when(e: BookingDate) {
  if (e.mode === "stay") return e.date + " 입실 " + e.start + " – " + e.until + " 퇴실 " + e.end +
    " · " + daysBetween(e.date, e.until) + "박";
  return (
    e.date.replaceAll("-", ".") +
    (e.until && e.until !== e.date ? " – " + e.until.replaceAll("-", ".") : "") +
    " · " +
    (e.start || "종일") +
    (e.end ? " – " + e.end : "")
  );
}

function UsageCalendar({ event, taken }: { event: SiteEvent; taken: Usage }) {
  const dates = datesFor(event);
  const today = dayInKorea();
  const firstBooked = Object.keys(taken).sort().find((key) => key.slice(0, 10) >= today);
  const [choice, change] = useState(() => choiceForDay(event,
    firstBooked?.slice(0, 10) ?? dates.find((d) => d >= today) ?? dates.at(-1) ?? event.date));
  const [open, toggle] = useState(false);
  return (
    <details className="bm-usage" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>{event.bookingPlan?.kind === "slots" ? "날짜별 시간대 현황" :
        event.bookingPlan?.kind === "stay" ? "숙박 현황" : "회차별 신청 현황"}</summary>
      {open && <BookingPicker event={event} taken={taken} choice={choice} onChange={change} inspect />}
    </details>
  );
}

export function BookingManager() {
  const { site, setSite, loading, error, reload } = useSite();
  return (
    <ManagementFrame current="bookings" className="planner booking-manager">
      {loading ? (
        <p role="status">예약을 불러오고 있어요…</p>
      ) : error || !site ? (
        <div className="state-panel" role="alert">
          <p>{error}</p>
          <Button onClick={reload}>다시 시도</Button>
        </div>
      ) : (
        <Manager key={site.ownerId} site={site} save={setSite} reloadSite={reload} />
      )}
    </ManagementFrame>
  );
}

type Filter = "all" | BookingStatus | { id: string; title: string };
function Manager({
  site,
  save,
  reloadSite,
}: {
  site: SiteRecord;
  save: (s: SiteRecord) => void;
  reloadSite: () => void;
}) {
  const [selectedSection, show] = useState<"inbox" | "schedule">();
  const [filter, choose] = useState<Filter>("all");
  const [page, setPage] = useState<BookingPage>();
  const [version, refresh] = useState(0);
  const [cursor, loadMore] = useState("");
  const [loading, wait] = useState(true);
  const [failed, fail] = useState("");
  const [notice, tell] = useState("");
  const [selected, select] = useState<Booking>();
  const [preview, setPreview] = useState<{ id?: string; draft: boolean }>();
  const [operation, operate] = useState<Operation>();
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [problem, setProblem] = useState("");

  const uid = site.ownerId;
  const { canAdd, canPublish, canSeeLive: live, canSeeDraft } = scheduleAccess(site);
  const rows = scheduleRows(site, "booking");
  const [mode, setMode] = useState<BookingMode>();
  const modes = (Object.keys(modeNames) as BookingMode[]).filter((kind) =>
    rows.some(({ entry }) => (entry.bookingPlan?.kind ?? "event") === kind));
  const activeMode = mode && modes.includes(mode) ? mode : undefined;
  const hasRequests = page && Object.values(page.stats).some(Boolean);
  const section = selectedSection ?? (page && !hasRequests && rows.length ? "schedule" : "inbox");
  const [recent, setRecent] = useState<string>();
  function target(row: (typeof rows)[number]) {
    const inDraft = canSeeDraft && !row.onlyPublic;
    const inPublic = live && !!row.live?.bookingCapacity;
    if (!inDraft && !inPublic) return;
    return { id: row.entry.id, draft: inDraft && (!inPublic || row.changed) };
  }
  const focused =
    rows.find((row) => row.entry.id === recent && target(row)) ??
    rows.find((row) => target(row) && availability(row.entry, page?.seats[row.entry.id] ?? 0).state === "open") ??
    rows.find((row) => target(row));
  const overview = focused ? target(focused) : canSeeDraft || live ? { draft: !live } : undefined;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams();
    if (typeof filter === "object") params.set("eventId", filter.id);
    else if (filter !== "all") params.set("status", filter);
    if (cursor) params.set("cursor", cursor);
    api<BookingPage>("/api/bookings?" + params, { signal }, uid)
      .then((data) => {
        if (signal.aborted) return;
        setPage((prev) => (cursor && prev ? { ...data, items: [...prev.items, ...data.items] } : data));
        wait(false);
      })
      .catch((e) => {
        if (!signal.aborted) {
          fail(e.message);
          wait(false);
        }
      });
    return () => controller.abort();
  }, [uid, filter, version, cursor]);

  function reload(next: Filter = filter) {
    choose(next);
    fail("");
    wait(true);
    loadMore("");
    refresh((n) => n + 1);
  }
  function open(next: Operation) {
    if ((next.mode === "add" || next.mode === "copy") && !canAdd) return;
    tell("");
    setConflict(false);
    setProblem("");
    operate(next);
  }
  async function saveEvent(change: ScheduleChange) {
    if (saving) return;
    setSaving(true);
    setProblem("");
    try {
      const next = await api<SiteRecord>(
        "/api/site/schedule",
        { method: "PATCH", body: JSON.stringify(change) },
        uid,
      );
      save(next);
      setMode(undefined);
      setRecent(change.action === "save" ? change.entry.id : undefined);
      operate(undefined);
      show("schedule");
      reload("all");
      tell(
        change.action === "delete"
          ? "예약 일정을 삭제했어요."
          : change.publish
            ? "홈페이지에 예약 일정을 반영했어요."
            : "초안에 저장했어요. 홈페이지에 반영하면 예약을 받을 수 있어요.",
      );
      window.dispatchEvent(new Event("bookings-updated"));
    } catch (e) {
      setConflict(e instanceof ApiError && e.status === 409);
      setProblem((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const showHistory = !!(canSeeDraft || live || rows.length || failed || hasRequests);
  const heading = (
    <>
      <header className="plan-header">
        <div>
          <h1>예약 관리</h1>
          <p>신청을 확인하고 예약자에게 확정 여부를 직접 알려 주세요.</p>
        </div>
        <div className="plan-buttons">
          {overview && (
            <Button variant="outline" onClick={() => setPreview(overview)}>
              <Eye size={18} aria-hidden />
              예약 미리보기
            </Button>
          )}
          <Button
            disabled={!canAdd}
            onClick={() => open({ mode: "add", entry: blankEvent(undefined, "booking") })}
          >
            <CalendarPlus size={18} aria-hidden />
            예약 일정 추가
          </Button>
        </div>
      </header>
      <CalendarNotice site={site} booking />
      {notice && (
        <p className="plan-saved" role="status">
          <Check size={16} aria-hidden />
          {notice}
        </p>
      )}
    </>
  );
  if (!showHistory) return heading;
  return (
    <>
      {heading}
      <div className="bm-toolbar">
        <div role="group" aria-label="예약 보기">
          <button
            aria-pressed={section === "inbox"}
            onClick={() => {
              show("inbox");
              reload("all");
            }}
          >
            <Inbox size={18} aria-hidden />
            신청 내역
            {!!page?.stats.pending && <b>{page.stats.pending}</b>}
          </button>
          <button aria-pressed={section === "schedule"} onClick={() => show("schedule")}>
            <CalendarCheck2 size={18} aria-hidden />
            예약 일정 <span>{rows.length}</span>
          </button>
        </div>
        <button
          aria-label="예약 새로고침"
          disabled={loading}
          onClick={() => {
            tell("");
            reload();
            window.dispatchEvent(new Event("bookings-updated"));
          }}
        >
          <RefreshCw size={17} aria-hidden />
        </button>
      </div>

      {failed && (
        <p className="bm-error" role="alert">
          {failed} <button onClick={() => reload()}>다시 불러오기</button>
        </p>
      )}
      {section === "inbox" ? (
        <section aria-label="신청 내역" className="bm-inbox">
          <div className="bm-filter" role="group" aria-label="신청 상태">
            <button aria-pressed={filter === "all"} onClick={() => reload("all")}>
              전체
            </button>
            {(Object.keys(bookingLabels) as BookingStatus[]).map((key) => (
              <button key={key} aria-pressed={filter === key} onClick={() => reload(key)}>
                {bookingLabels[key]} {page?.stats[key] ?? 0}
              </button>
            ))}
          </div>
          {typeof filter === "object" && (
            <p className="bm-narrow">
              ‘{filter.title}’ 신청 내역 <button onClick={() => reload("all")}>전체 보기</button>
            </p>
          )}
          {loading && (
            <p className="bm-load" role="status">
              신청 내역을 불러오고 있어요…
            </p>
          )}
          {(!loading || cursor) && page && !failed && (
            <>
              {!page.items.length && (
                <div className="bm-empty">
                  <CalendarCheck2 size={34} aria-hidden />
                  <h2>{filter === "all" ? "아직 신청한 분이 없어요" : "해당하는 신청이 없어요"}</h2>
                  {filter === "all" && canSeeDraft && (
                    <p>
                      {!rows.length
                        ? "예약 일정을 추가하고 홈페이지에 반영하면 여기에서 신청을 확인할 수 있어요."
                        : "홈페이지에서 예약을 신청하면 확인 대기 목록에 표시돼요."}
                    </p>
                  )}
                </div>
              )}
              {page.items.map((item) => (
                <button
                  className="bm-request"
                  key={item.id}
                  onClick={() => {
                    tell("");
                    select(item);
                  }}
                >
                  <span className="bm-tag" data-state={item.status}>
                    {bookingLabels[item.status]}
                  </span>
                  <span>
                    <strong>
                      {item.name} · {item.people}명
                    </strong>
                    <small>{item.phone}</small>
                  </span>
                  <span>
                    <strong>{modeNames[item.event.mode ?? "event"]} · {item.event.title}</strong>
                    <small>{when(item.event)}</small>
                  </span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              ))}
              {page.cursor && (
                <Button
                  variant="outline"
                  className="bm-more"
                  disabled={loading}
                  onClick={() => {
                    wait(true);
                    loadMore(page.cursor!);
                  }}
                >
                  더 보기
                </Button>
              )}
            </>
          )}
        </section>
      ) : (
        <section aria-label="예약 일정 목록" className="bm-plans">
          {!rows.length && (
            <div className="bm-empty">
              <CalendarCheck2 size={34} aria-hidden />
              <h2>등록한 예약 일정이 없어요</h2>
              {canAdd && <p>예약 일정 추가를 눌러 행사, 정기 수업, 숙박, 시간대 중 방식을 선택하세요.</p>}
            </div>
          )}
          {modes.length > 1 && (
            <div className="bm-filter" role="group" aria-label="예약 방식 필터">
              <button aria-pressed={!activeMode} onClick={() => setMode(undefined)}>전체</button>
              {modes.map((kind) => (
                <button key={kind} aria-pressed={activeMode === kind} onClick={() => setMode(kind)}>
                  {modeNames[kind]}
                </button>
              ))}
            </div>
          )}
          {rows.filter(({ entry }) => !activeMode || (entry.bookingPlan?.kind ?? "event") === activeMode).map((row) => {
            const e = row.entry;
            const publicEntry = live ? row.live : undefined;
            const capacity = publicEntry?.bookingCapacity;
            const reserved = page?.seats[e.id] ?? 0;
            const previewTarget = target(row);
            const offer = publicEntry && capacity ? publicEntry : e;
            const usage = typeof reserved === "number" ? {} : reserved;
            const status = availability(offer, reserved);
            const state = !capacity ? "초안" : status.state === "open" ? "접수 중" :
              status.state === "full" ? "정원 마감" : "접수 종료";
            return (
              <article className="bm-plan" key={e.id}>
                <div className="bm-offer">
                  <span className="bm-tag" data-state={state === "접수 중" ? "confirmed" : "draft"}>
                    {state}
                  </span>
                  <div>
                    <h2>{e.title}</h2>
                    {e.bookingPlan && <p>{bookingSummary(e)}</p>}
                    <p>
                      {e.bookingPlan?.kind === "stay" ? e.date + " – " + e.until + " · 입실 " + e.start + " · 퇴실 " + e.end : when(e)}
                      {e.place && " · " + e.place}
                    </p>
                    {capacity && status.next && <p className="bm-next">다음 예약 가능 · {status.next.replace("T", " ")}</p>}
                    {row.changed && publicEntry && (
                      <p>
                        수정한 초안이에요. 공개 중인 일정은 ‘{publicEntry.title}’ {when(publicEntry)}입니다.
                      </p>
                    )}
                    {row.onlyPublic && <p>현재 공개본에만 있는 일정이에요.</p>}
                  </div>
                  <strong>
                    <span className="bm-kind">{modeNames[e.bookingPlan?.kind ?? "event"]}</span>
                    {offer.bookingPlan ? (page ? Object.keys(usage).length + ({
                      slots: "개 시간대", repeat: "개 회차", stay: "박",
                    }[offer.bookingPlan.kind]) + " 예약" : "–") :
                      (page && typeof reserved === "number" ? reserved : "–") + " / " + (capacity || e.bookingCapacity) + "명"}
                  </strong>
                </div>
                {offer.bookingPlan && page && <UsageCalendar key={offer.date + offer.until + offer.bookingPlan.kind}
                  event={offer} taken={usage} />}
                <div className="bm-tools">
                  <button
                    onClick={() => {
                      show("inbox");
                      reload({ id: e.id, title: e.title });
                    }}
                  >
                    신청자 보기
                  </button>
                  {previewTarget && (
                    <button onClick={() => setPreview(previewTarget)}>
                      <Eye size={15} aria-hidden />
                      미리보기
                    </button>
                  )}
                  <button
                    disabled={row.onlyPublic && !canAdd}
                    onClick={() => open({ mode: "edit", entry: e, row })}
                  >
                    <Pencil size={15} aria-hidden />
                    수정
                  </button>
                  <button disabled={!canAdd} onClick={() => open({ mode: "copy", entry: copyEvent(e) })}>
                    <Copy size={15} aria-hidden />
                    복제
                  </button>
                  <button onClick={() => open({ mode: "delete", entry: e, row })}>
                    <Trash2 size={15} aria-hidden />
                    삭제
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
      {operation && (
        <EventDialog
          action={operation}
          revision={site.revision}
          canPublish={canPublish}
          error={problem}
          busy={saving}
          conflict={conflict}
          reload={reloadSite}
          close={() => operate(undefined)}
          commit={saveEvent}
        />
      )}
      {preview && (
        <SchedulePreview
          site={site}
          target={preview}
          booking
          seats={page?.seats}
          close={() => setPreview(undefined)}
        />
      )}
      {selected && (
        <BookingDetail
          item={selected}
          uid={uid}
          close={() => select(undefined)}
          done={(message) => {
            select(undefined);
            tell(message);
            reload();
            window.dispatchEvent(new Event("bookings-updated"));
          }}
        />
      )}
    </>
  );
}

function BookingDetail({
  item,
  uid,
  close,
  done,
}: {
  item: Booking;
  uid: string;
  close: () => void;
  done: (message: string) => void;
}) {
  const [note, setNote] = useState(item.note);
  const [action, ask] = useState<"cancel" | "delete">();
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [conflict, setConflict] = useState(false);
  const submittedAt = new Date(item.createdAt).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const identity = { id: item.id, revision: item.revision };
  async function send(change: BookingChange) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await api("/api/bookings", { method: "PATCH", body: JSON.stringify(change) }, uid);
      done(
        change.action === "delete"
          ? "신청 내역을 삭제했어요."
          : change.status === item.status
            ? "메모를 저장했어요."
            : change.status === "confirmed"
              ? "예약을 확정했어요. 신청자에게 직접 알려 주세요."
              : "예약을 취소하고 자리를 돌려놓았어요.",
      );
    } catch (e) {
      fail((e as Error).message);
      setConflict(e instanceof ApiError && (e.status === 409 || e.status === 404));
    } finally {
      lock(false);
    }
  }
  function update(status: BookingStatus) {
    return send({ action: "update", ...identity, status, note });
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent
        className="bm-detail"
        onPointerDownOutside={(e) => {
          if (busy || note !== item.note) e.preventDefault();
        }}
      >
        <DialogTitle>예약 상세</DialogTitle>
        <DialogDescription>
          접수 번호 {item.id.slice(0, 8).toUpperCase()} · {submittedAt} (한국 시간)
        </DialogDescription>
        <div className="bm-detail-info">
          <span className="bm-tag" data-state={item.status}>
            {bookingLabels[item.status]}
          </span>
          <h3>{modeNames[item.event.mode ?? "event"]} · {item.event.title}</h3>
          <p>{when(item.event)}</p>
          {item.event.place && <p>{item.event.place}</p>}
        </div>
        <div className="bm-contact">
          <strong>
            {item.name} · {item.people}명
          </strong>
          <a href={"tel:" + item.phone.replace(/[^\d+]/g, "")}>
            <Phone size={16} aria-hidden />
            {item.phone}
          </a>
        </div>
        {item.message && (
          <div className="bm-message">
            <b>요청 사항</b>
            <p>{item.message}</p>
          </div>
        )}
        <label>
          운영자 메모 <span>나만 볼 수 있어요</span>
          <textarea
            disabled={busy}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
          />
        </label>
        <p className="bm-help">확정이나 취소 안내는 자동 발송되지 않아요. 신청자에게 직접 연락해 주세요.</p>
        {error && (
          <p className="bm-error" role="alert">
            {error}
          </p>
        )}
        {conflict ? (
          <Button onClick={() => done("신청 목록을 새로고침했어요.")}>최신 내역 보기</Button>
        ) : action ? (
          <div className="bm-ask">
            <p>
              {action === "cancel"
                ? "예약을 취소하면 자리가 다시 열려요. 취소할까요?"
                : "예약자 정보와 메모가 영구 삭제돼요. 삭제할까요?"}
            </p>
            <div>
              <Button disabled={busy} variant="outline" onClick={() => ask(undefined)}>
                돌아가기
              </Button>
              <Button
                disabled={busy}
                variant="destructive"
                onClick={() =>
                  action === "cancel" ? update("cancelled") : send({ action: "delete", ...identity })
                }
              >
                {action === "cancel" ? "취소 확정" : "영구 삭제"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="bm-actions">
            {item.status !== "cancelled" && (
              <Button variant="ghost" disabled={busy} onClick={() => ask("cancel")}>
                예약 취소
              </Button>
            )}
            {(item.status === "cancelled" || mayDeleteBooking(item.event)) && (
              <Button variant="ghost" disabled={busy} onClick={() => ask("delete")}>
                내역 삭제
              </Button>
            )}
            <Button
              variant="outline"
              disabled={busy || item.note === note}
              onClick={() => update(item.status)}
            >
              메모 저장
            </Button>
            {item.status === "pending" && (
              <Button disabled={busy} onClick={() => update("confirmed")}>
                예약 확정
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
