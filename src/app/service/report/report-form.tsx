"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { reportConsent, reportTypes } from "@/lib/content-policy";
import { quoteDays } from "@/lib/quotes";

export function ReportForm({ slug }: { slug: string }) {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const saved = useRef<{ id: string; data: string } | null>(null);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    const fields = new FormData(e.currentTarget);
    const params = Object.fromEntries(fields.entries());
    const data = JSON.stringify(params);
    if (data !== saved.current?.data) saved.current = { id: crypto.randomUUID(), data };
    setError("");
    inFlight.current = true;
    setPending(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, requestId: saved.current.id }),
        signal: AbortSignal.timeout(20000),
      });
      const answer = await res.json();
      if (!res.ok || !answer.received)
        setError(
          answer.issues?.[0]?.path === "slug"
            ? "신고 대상의 홈페이지 주소를 확인해 주세요."
            : answer.error || "신고를 접수하지 못했어요.",
        );
      else {
        setDone(true);
        window.scrollTo(0, 0);
      }
    } catch {
      setError("접수 여부를 확인하지 못했어요. 다시 시도하거나 고객센터로 알려 주세요.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return (
    <div className="quote-layout">
      <header>
        <span className="mp-kicker">이즈마이페이지 · 권리 보호</span>
        <h1>홈페이지 신고</h1>
        <p>개별 홈페이지의 게시물은 해당 회원이 관리합니다. 구체적인 위치와 사유를 알려 주세요.</p>
        <p>권리 침해 소명 자료, 게시 중단·재개 요청과 이의 신청은 모두컴퍼니 고객센터로 보내 주세요.</p>
        <a style={{ textDecoration: "underline" }} href="mailto:airiska2025@gmail.com">
          airiska2025@gmail.com
        </a>
        <p>
          <a
            style={{ textDecoration: "underline" }}
            href="/terms#content-policy"
            target="_blank"
            rel="noopener"
          >
            신고·조치 기준 보기
          </a>
        </p>
      </header>
      {done ? (
        <section role="status">
          <h2>신고가 접수됐어요</h2>
          <p>
            공개본을 자동으로 재검사했어요. 추가 확인이나 결과 안내가 필요하면 남겨 주신 이메일로 연락드려요.
          </p>
          <Link className="mp-quiet" href="/">
            홈으로
          </Link>
        </section>
      ) : (
        <form onSubmit={send}>
          <fieldset disabled={pending}>
            <label className="quote-field">
              홈페이지 주소 (마지막 / 뒤의 이름)
              <input
                required
                name="slug"
                defaultValue={slug}
                readOnly={!!slug}
                minLength={3}
                maxLength={30}
                pattern="[a-z0-9\-]{3,30}"
                placeholder="예시 · onyu"
              />
            </label>
            <label className="quote-field">
              신고 사유
              <select
                name="reason"
                required
                defaultValue=""
                style={{
                  border: "1px solid #cdcdca",
                  borderRadius: 10,
                  padding: 12,
                  fontWeight: 400,
                  minWidth: 0,
                }}
              >
                <option value="" disabled>
                  선택해 주세요
                </option>
                {reportTypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="quote-field">
              문제 위치와 내용, 요청 사항
              <textarea
                rows={5}
                required
                name="message"
                minLength={5}
                maxLength={2000}
                placeholder="게시물 위치와 침해 사실, 원하시는 조치를 알려 주세요."
              />
            </label>
            <p>불법 영상이나 사진을 복제·첨부하지 마세요. 주민등록번호 등 민감한 정보는 제외해 주세요.</p>
            <label className="quote-field">
              회신 이메일
              <input name="contact" type="email" autoComplete="email" required maxLength={160} />
            </label>
            <input name="website" type="text" hidden autoComplete="off" />
            <div className="quote-consent">
              <label>
                <input name="consent" type="checkbox" required value={reportConsent} />
                개인정보 수집·이용에 동의합니다 (필수)
              </label>
              <p>
                모두컴퍼니가 신고 조사와 회신을 위해 이메일, 신고 내용과 처리 기록을 접수 후 {quoteDays}일간
                보관합니다. 동의를 거부하면 온라인 접수가 제한됩니다.{" "}
                <a href="/privacy" target="_blank" rel="noopener">
                  개인정보 처리방침
                </a>
              </p>
            </div>
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="mp-primary" disabled={pending}>
            {pending ? "접수 중…" : "신고 접수하기"}
          </button>
        </form>
      )}
    </div>
  );
}
