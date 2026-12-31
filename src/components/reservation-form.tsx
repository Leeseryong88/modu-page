"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import type { SiteEvent } from "@/lib/site-structure";
import { bookingKey, remainingFor, resolveChoice, type Choice, type Availability, type AvailabilityList } from "@/lib/booking-details";
import { BookingPicker, choiceForDay } from "./booking-picker";
import { bookingSummary, modeNames } from "@/lib/booking-plan";
import { dateLabel } from "@/lib/schedule-dates";

function endpoint(slug: string) {
  return "/api/public/bookings/" + encodeURIComponent(slug);
}

// Never load availability from an editor, preview or sample site.
export function useBookingSlots(slug?: string) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{ slug: string; slots?: AvailabilityList }>();
  const refresh = useCallback(() => setRequest((n) => n + 1), []);
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    const { signal } = controller;
    fetch(endpoint(slug), { signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const slots: AvailabilityList = await response.json();
        if (!signal.aborted) setResult({ slug, slots });
      })
      .catch(() => {
        if (!signal.aborted) setResult({ slug });
      });
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [slug, request, refresh]);
  return {
    slots: result?.slug === slug ? result?.slots : undefined,
    failed: !!slug && result?.slug === slug && !result.slots,
    refresh,
  };
}

export function bookingLabel(e: SiteEvent, slot?: Availability) {
  if (slot && slot.eventKey !== bookingKey(e)) return "일정 변경 · 새로고침 필요";
  if (slot?.state === "past") return "접수 종료";
  if (slot?.state === "full") return "정원 마감";
  if (slot?.state === "closed" || e.status !== "open") return "예약 마감";
  if (e.bookingPlan) return slot?.next ? "다음 예약 가능일 " + slot.next.slice(0, 10).replaceAll("-", ".") : "예약 가능";
  return slot ? "예약 가능 · " + slot.remaining + "명 남음" : "예약 · 정원 " + e.bookingCapacity + "명";
}

export function ReservationForm({
  slug,
  initialDay,
  siteName,
  event,
  slot,
  close,
  refresh,
}: {
  slug?: string;
  initialDay: string;
  siteName: string;
  event: SiteEvent;
  slot?: Availability;
  close: () => void;
  refresh: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const complete = useRef<HTMLHeadingElement>(null);
  const request = useRef<{ id: string; body: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [people, setPeople] = useState("1");
  const [choice, setChoice] = useState<Choice | undefined>(() => event.bookingPlan
    ? choiceForDay(event, initialDay || slot?.next?.slice(0, 10) || event.date)
    : undefined);
  const [details, showDetails] = useState(!event.bookingPlan);
  function changeStep(value: boolean) {
    showDetails(value);
    setError("");
    if (dialog.current) dialog.current.scrollTop = 0;
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>("#booking-title")?.focus());
  }
  const selected = resolveChoice(event, choice);
  const taken = slot?.taken ?? {};
  const seats = selected && slot?.state === "open" && slot.eventKey === bookingKey(event)
    ? choice ? remainingFor(event, selected, taken) : slot.remaining : 0;
  const summary = selected && (event.bookingPlan?.kind === "stay"
    ? selected.date + " 입실 " + selected.start + " – " + selected.until + " 퇴실 " + selected.end
    : dateLabel(selected) + " " + (selected.start || "종일") + (selected.end ? " – " + selected.end : ""));
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    if (receipt) complete.current?.focus();
  }, [receipt]);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (busy || !seats || !slug || !details) return;
    const form = new FormData(ev.currentTarget);
    const data = {
      eventId: event.id,
      eventKey: bookingKey(event),
      choice,
      people: Number(people),
      name: form.get("name"),
      phone: form.get("phone"),
      message: form.get("message"),
      consent: form.get("consent") === "on",
      website: form.get("website"),
    };
    const body = JSON.stringify(data);
    const requestId = request.current?.body === body ? request.current.id : crypto.randomUUID();
    request.current = { body, id: requestId };
    setError("");
    setBusy(true);
    try {
      const { bookingInput } = await import("@/lib/bookings");
      const parsed = bookingInput.safeParse({ ...data, requestId });
      if (!parsed.success) {
        setError(parsed.error.issues[0].message);
        return;
      }
      const res = await fetch(endpoint(slug), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || "접수하지 못했어요. 잠시 후 다시 시도해 주세요.");
        if (res.status === 409) refresh();
        return;
      }
      if (payload.received !== true || payload.id !== requestId) throw new Error();
      setReceipt(payload.id);
      refresh();
    } catch {
      setError("접수 결과를 확인할 수 없어요. 같은 내용으로 다시 신청해도 중복 접수되지 않아요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      aria-labelledby="booking-title"
      ref={dialog}
      className="visitor-booking"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <button type="button" className="booking-close" aria-label="닫기" disabled={busy} onClick={close}>
        <X size={20} />
      </button>
      {receipt ? (
        <div className="booking-received" role="status">
          <Check size={32} aria-hidden />
          <h2 id="booking-title" tabIndex={-1} ref={complete}>
            예약을 신청했어요
          </h2>
          <p>아직 확정 전이에요. 운영자가 입력하신 연락처로 확인해 드려요.</p>
          <div className="booking-summary">
            <strong>{event.title}</strong>
            {summary} · {people}명
            <span>접수 번호 {receipt.slice(0, 8).toUpperCase()}</span>
          </div>
          <button type="button" className="booking-submit" onClick={close}>
            확인
          </button>
        </div>
      ) : (
        <>
          <h2 id="booking-title" tabIndex={-1}>{event.bookingPlan
            ? details ? "예약자 정보" : modeNames[event.bookingPlan.kind] : "예약 신청"}</h2>
          <div className="booking-summary">
            <strong>{event.title}</strong>
            <span>{event.bookingPlan ? bookingSummary(event) : summary} (한국 시간)</span>
            {event.place && <span>{event.place}</span>}
            {!choice && <b>{slot ? bookingLabel(event, slot) : "남은 자리를 확인해 주세요."}</b>}
          </div>
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              {choice && (
                <>
                  {!details && <BookingPicker event={event} taken={taken} choice={choice} onChange={(value) => {
                    setChoice(value);
                    setError("");
                  }} />}
                  <div className="bp-picked" role="status" data-error={!!selected && !seats}>
                    <b>{summary || (event.bookingPlan?.kind === "slots" ? "시작 시간을 선택하세요." : "숙박일을 다시 선택하세요.")}</b>
                    {selected && (seats ? (event.bookingPlan?.kind === "stay" ? "한 팀 · 최대 " : "예약 가능 ") + seats + "명" :
                      "이 일정은 마감됐어요. 다른 날짜나 시간을 선택하세요.")}
                  </div>
                  {details && <button className="bp-back" type="button" onClick={() => changeStep(false)}>
                    날짜와 시간 다시 선택
                  </button>}
                </>
              )}
              {slug && (
                <div className="bp-guest" hidden={!details}>
                  <div className="booking-pair">
                    <label>
                      이름
                      <input name="name" autoComplete="name" required maxLength={40} />
                    </label>
                    <label>
                      예약 인원 (명)
                      <input
                        name="people"
                        type="number"
                        inputMode="numeric"
                        required
                        min={1}
                        max={seats || 1}
                        value={people}
                        onChange={(e) => setPeople(e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    연락처
                    <input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="연락 가능한 전화번호"
                      maxLength={24}
                      required
                    />
                  </label>
                  <label>
                    요청 사항 (선택)
                    <textarea name="message" maxLength={500} rows={2} placeholder="필요한 내용만 적어 주세요." />
                  </label>
                  <input hidden name="website" autoComplete="off" tabIndex={-1} aria-hidden />
                  <p>
                    예약 확인과 안내를 위해 {siteName || "홈페이지 운영자"}에 이름, 연락처, 예약 일정, 인원, 요청
                    사항을 전달해요. 처리 목적을 달성하면 삭제하며, 동의하지 않으면 온라인 신청이 어려워요.
                  </p>
                  <label className="booking-agree">
                    <input name="consent" type="checkbox" required />
                    개인정보 수집 및 제공에 동의합니다. (필수)
                  </label>
                </div>
              )}
            </fieldset>
            {error && <p role="alert">{error}</p>}
            {!slug ? <p>미리보기에서는 예약을 접수하지 않아요.</p> : !slot ? (
              <button type="button" onClick={refresh}>남은 자리 다시 확인</button>
            ) : !details ? (
              <div className="bp-continue">
                <button type="button" disabled={!seats} className="booking-submit" onClick={() => changeStep(true)}>
                  {seats ? "예약자 정보 입력" : selected ? "다른 날짜를 선택하세요" : "시간을 선택하세요"}
                </button>
              </div>
            ) : (
              <>
                {!choice && !seats && !error && <p role="alert">현재 신청할 수 없어요. 다른 일정을 선택해 주세요.</p>}
                <button type="submit" disabled={busy || !seats} className="booking-submit">
                  {busy ? "접수 중…" : "예약 신청하기"}
                </button>
                <p>운영자가 확인한 뒤 예약이 확정돼요.</p>
              </>
            )}
          </form>
        </>
      )}
    </dialog>
  );
}
