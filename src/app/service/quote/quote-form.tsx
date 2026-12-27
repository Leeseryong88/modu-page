"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CircleCheck } from "lucide-react";
import { quoteServices, quoteDays, isQuoteContact, quoteConsent } from "@/lib/quotes";

export function QuoteForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const request = useRef<{ body: string; id: string } | null>(null);
  const sending = useRef(false);
  const notice = useRef<HTMLHeadingElement>(null);
  function fail(text: string) {
    setError(text);
    requestAnimationFrame(() => notice.current?.focus());
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    const fields = new FormData(e.currentTarget);
    const read = (k: string) => String(fields.get(k) || "").trim();
    const name = read("name"),
      contact = read("contact"),
      message = read("message"),
      services = fields.getAll("services");
    if (!services.length) return fail("필요한 작업을 하나 이상 선택해 주세요.");
    if (message.length < 5) return fail("제작 의뢰 내용을 5자 이상 입력해 주세요.");
    if (!name) return fail("이름이나 업체명을 입력해 주세요.");
    if (!isQuoteContact(contact)) return fail("연락받을 전화번호 또는 이메일을 확인해 주세요.");
    const data = { services, message, name, contact, consent: read("consent"), website: read("website") };
    const body = JSON.stringify(data);
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() };
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, requestId: request.current.id }),
        signal: AbortSignal.timeout(20000),
      });
      const response = await res.json();
      if (!res.ok || !response.received)
        return fail(response.error || "접수하지 못했어요. 다시 시도해 주세요.");
      setDone(true);
      requestAnimationFrame(() => notice.current?.focus());
    } catch {
      fail(
        "접수 여부를 확인하지 못했어요. 연결을 확인하고 다시 눌러 주세요. 같은 내용은 중복 접수되지 않아요.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  if (done)
    return (
      <section className="quote-done" role="status">
        <CircleCheck size={48} aria-hidden />
        <h1 ref={notice} tabIndex={-1}>
          견적 문의가 접수됐어요
        </h1>
        <p>담당자가 의뢰 내용을 검토한 후 남겨 주신 연락처로 예상 비용과 일정을 안내해 드릴게요.</p>
        <Link className="mp-primary" href="/service/pricing">
          요금제로 돌아가기
        </Link>
      </section>
    );
  return (
    <>
      <Link className="quote-back" href="/service/pricing">
        <ArrowLeft size={16} /> 요금제
      </Link>
      <div className="quote-layout">
        <header>
          <span className="mp-kicker">맞춤 제작 의뢰</span>
          <h1>견적 문의하기</h1>
          <p>필요한 작업을 알려 주세요. 담당자가 제작 가능 여부와 예상 비용, 일정을 확인해 연락드려요.</p>
          <p>문의만으로 제작이 확정되거나 비용이 청구되지는 않아요.</p>
        </header>
        <form onSubmit={submit} aria-label="제작 견적 의뢰" aria-busy={busy}>
          <fieldset disabled={busy}>
            <legend>
              어떤 작업이 필요하세요? <small>복수 선택 가능</small>
            </legend>
            <div className="quote-options">
              {quoteServices.map((service) => (
                <label key={service}>
                  <input type="checkbox" name="services" value={service} />
                  {service}
                </label>
              ))}
            </div>
            <label className="quote-field">
              의뢰 내용
              <textarea
                name="message"
                required
                minLength={5}
                maxLength={2000}
                rows={5}
                placeholder="예를 들어, 꽃집 홈페이지에 제 도메인을 연결하고 예약 기능을 추가하고 싶어요."
              />
            </label>
            <p>원하는 예산이나 오픈 날짜가 있다면 함께 적어 주세요.</p>
            <label className="quote-field">
              이름 또는 업체명
              <input name="name" autoComplete="name" required maxLength={60} />
            </label>
            <label className="quote-field">
              답변받을 전화번호 또는 이메일
              <input
                name="contact"
                required
                maxLength={160}
                autoCapitalize="none"
                spellCheck={false}
                placeholder="전화번호와 이메일 중 하나만 입력해 주세요"
              />
            </label>
            <input name="website" type="text" hidden tabIndex={-1} autoComplete="off" />
            <div className="quote-consent">
              <label>
                <input type="checkbox" required name="consent" value={quoteConsent} />
                개인정보 수집·이용에 동의합니다 (필수)
              </label>
              <p>
                모두컴퍼니가 견적 산정과 회신을 위해 이름 또는 업체명, 연락처, 의뢰 유형과 내용, 상담 기록을
                접수일부터 {quoteDays}일간 보관합니다. 동의를 거부할 수 있으며, 거부 시 온라인 접수가
                어렵습니다.{" "}
                <a href="/privacy" target="_blank" rel="noopener">
                  개인정보 처리방침
                </a>
              </p>
            </div>
          </fieldset>
          {error && (
            <p ref={notice} tabIndex={-1} role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="mp-primary" disabled={busy}>
            {busy ? "접수 중…" : "견적 요청 보내기"} <ArrowRight size={17} />
          </button>
        </form>
      </div>
    </>
  );
}
