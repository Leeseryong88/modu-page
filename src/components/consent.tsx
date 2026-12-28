"use client";
import { useState } from "react";
import { firebaseClient } from "@/lib/firebase-client";
import { POLICY } from "@/lib/subscription";
import { authReturnPath } from "@/lib/start-path";
import "./plans.css";

export function Consent({ email, logout }: { email: string; logout: () => Promise<void> }) {
  const [terms, setTerms] = useState(false),
    [privacy, setPrivacy] = useState(false),
    [age, setAge] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit() {
    if (busy || !terms || !privacy || !age) return;
    setBusy(true);
    try {
      const user = firebaseClient().auth.currentUser;
      if (!user || user.email !== email) throw Error();
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { Authorization: "Bearer " + (await user.getIdToken()), "Content-Type": "application/json" },
        body: JSON.stringify({ terms, privacy, age14: age, version: POLICY }),
      });
      if (!response.ok || !(await response.json()).agreed) throw Error();
      window.location.replace(authReturnPath(location.pathname + location.search + location.hash));
    } catch {
      setError("동의 내용을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
      setBusy(false);
    }
  }
  return (
    <main id="main" className="mp-plan mp-consent">
      <span className="mp-kicker">이즈마이페이지 · 이용 동의</span>
      <h1>시작 전에 확인해 주세요</h1>
      <p>{email}</p>
      <p>제작과 저장은 무료예요. 구독은 공개할 때 따로 선택해요. 여기서는 결제에 동의하지 않아요.</p>
      <fieldset disabled={busy}>
        <label>
          <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />만 14세 이상입니다
          (필수)
        </label>
        <label>
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          이용약관에 동의합니다 (필수)
        </label>
        <div>
          <a href="/terms" target="_blank" rel="noopener">
            이용약관
          </a>{" "}
          ·{" "}
          <a href="/service/refunds" target="_blank" rel="noopener">
            해지·환불 규정
          </a>
        </div>
        <label>
          <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
          개인정보 수집·이용에 동의합니다 (필수)
        </label>
        <div>
          계정 식별, 초안 저장과 고객 지원을 위해 계정 식별자, 이메일, 이름·프로필 사진(제공 시), 동의
          기록을 회원 탈퇴 시까지 이용합니다. 이메일 가입 시 비밀번호는 Firebase에서 인증에 사용합니다.
          법정 보관 기록은 별도입니다. 거부할 수 있으며 거부 시 회원
          기능이 제한됩니다.{" "}
          <a target="_blank" href="/privacy" rel="noopener">
            개인정보 처리방침
          </a>
        </div>
        <button className="mp-primary" disabled={!age || !terms || !privacy} onClick={submit}>
          {busy ? "저장 중…" : "동의하고 계속하기"}
        </button>
        <button
          className="mp-quiet"
          onClick={() => void logout().catch(() => setError("로그아웃에 실패했어요."))}
        >
          동의하지 않고 로그아웃
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
