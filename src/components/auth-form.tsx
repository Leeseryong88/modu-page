"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, LockKeyhole } from "lucide-react";
import {
  authMessage,
  firebaseConfigured,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from "@/lib/firebase-client";
import { startModeFromPath } from "@/lib/start-path";
import { BRAND } from "@/lib/brand";
import { useAuth, AuthProvider } from "./auth-provider";
import { BrandLogo } from "./site-header";
import { Button } from "./ui/button";
import "@/app/management.css";
import "./google-auth.css";

type AuthProps = { mode: "signup" | "login" | "reset"; next?: string };

export function AuthForm(props: AuthProps) {
  return <AuthProvider><SignIn key={props.mode} {...props} /></AuthProvider>;
}

function SignIn({ mode, next = "/dashboard" }: AuthProps) {
  const signup = mode === "signup";
  const reset = mode === "reset";
  const query = "?next=" + encodeURIComponent(next);
  const start = startModeFromPath(next);
  const afterAuth = signup ? "가입하면" : "로그인하면";
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const pending = useRef(false);
  const { user, loading, error: sessionError } = useAuth();
  const router = useRouter();
  const disabled = !!busy || loading || !!user || !firebaseConfigured;
  useEffect(() => { if (user) router.replace(next); }, [user, router, next]);

  async function submit(method: "email" | "google", action: () => Promise<unknown>) {
    if (disabled || pending.current) return;
    pending.current = true;
    setBusy(method);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email"));
    if (reset) {
      void submit("email", async () => {
        await requestPasswordReset(email);
        setSent(true);
      });
      return;
    }
    const password = String(data.get("password"));
    if (signup && password !== data.get("confirmation")) {
      setError("비밀번호가 일치하지 않아요. 다시 확인해 주세요.");
      event.currentTarget.querySelector<HTMLInputElement>("#confirmation")?.focus();
      return;
    }
    void submit("email", () => signup ? signUpWithEmail(email, password) : signInWithEmail(email, password));
  }

  return (
    <div className="auth-page">
      <div className="auth-brand"><BrandLogo /></div>
      <main id="main" className="auth-layout">
        <aside className="auth-aside">
          <span className="eyebrow">퍼스널 브랜딩 사이트</span>
          <h1>{signup ? "내 이름으로 시작하는\n나만의 사이트" : "반가워요.\n홈페이지를 이어서 만들어볼까요?"}</h1>
          <p>나에게 맞는 디자인을 고르고<br />완성되면 링크 하나로 공유하세요.</p>
          <div className="auth-notes">
            <p><CheckCircle2 size={19} />사진과 정보만으로 만드는 홈페이지</p>
            <p><CheckCircle2 size={19} />원하는 때에 저장하고 이어서 작성</p>
            <p><CheckCircle2 size={19} />확인한 후, 내 주소로 직접 공개</p>
          </div>
          <span className="auth-aside-foot">나의 일을, 나답게 소개하는 곳. {BRAND.name}</span>
        </aside>
        <section className="auth-card" aria-labelledby="auth-title">
          <h2 id="auth-title">
            <span className="auth-icon"><LockKeyhole size={21} /></span>
            {reset ? "비밀번호 재설정" : signup ? "회원가입" : "로그인"}
          </h2>
          {reset ? (
            <p className="muted">가입한 이메일 주소로 비밀번호를 바꿀 수 있는 링크를 보내드려요.</p>
          ) : start ? (
            <p className="muted">{afterAuth} {start === "industry" ? "직업이나 업종을 고르는 화면이 열려요."
              : start === "example" ? "선택한 예시로 이어져요. 이름이나 상호부터 입력해 보세요."
              : "선택한 디자인에 내 이름과 사진을 넣을 수 있어요."}</p>
          ) : next.includes("example=") && (
            <p className="muted">{afterAuth} 선택한 예시로 시작할 수 있어요.</p>
          )}
          {!firebaseConfigured && <p className="notice" role="alert">서비스 연결을 준비 중이에요. 잠시 후 다시 시도해 주세요.</p>}
          <form method="post" onSubmit={submitEmail} onInput={() => { setError(""); setSent(false); }}>
            <div className="field">
              <label htmlFor="email">이메일</label>
              <input id="email" name="email" type="email" autoComplete="username" placeholder="name@example.com"
                autoCapitalize="none" spellCheck={false} required disabled={disabled} />
            </div>
            {!reset && <PasswordField signup={signup} disabled={disabled} />}
            {signup && <PasswordField signup confirmation disabled={disabled} />}
            {(error || sessionError) && <p className="field-error" role="alert">{error || sessionError}</p>}
            {sent && <p className="field-success" role="status">가입한 이메일이라면 재설정 링크가 도착할 거예요. 스팸함도 확인해 주세요.</p>}
            <Button className="full-width" type="submit" disabled={disabled || sent}>
              {busy === "email" ? (reset ? "메일 보내는 중…" : signup ? "가입 중…" : "로그인 중…")
                : loading || user ? "로그인 확인 중…"
                : reset ? "재설정 메일 보내기" : signup ? "이메일로 가입하기" : "이메일로 로그인"}
            </Button>
          </form>
          {sessionError && <Button variant="outline" className="full-width" onClick={() => location.reload()}>로그인 연결 다시 확인</Button>}
          {!reset && (
            <>
              <div className="auth-divider">또는</div>
              <Button className="full-width google-auth-button" variant="outline" type="button"
                onClick={() => void submit("google", signInWithGoogle)} disabled={disabled}>
                <GoogleMark />{busy === "google" ? "구글 계정 확인 중…" : signup ? "Google로 가입하기" : "Google로 로그인"}
              </Button>
            </>
          )}
          <p className="auth-switch">
            {mode === "login" ? (
              <>
                <Link href={"/signup" + query}>회원가입</Link>
                <Link href={"/reset-password" + query}>비밀번호 찾기</Link>
              </>
            ) : (
              <>{signup && "이미 계정이 있나요?"}<Link href={"/login" + query}>{reset ? "로그인으로 돌아가기" : "로그인"}</Link></>
            )}
          </p>
          {!reset && (
            <p className="google-auth-help">
              Google Firebase(미국)에서 계정을 인증해요. 첫 로그인 후{" "}
              <a href="/terms" target="_blank" rel="noopener">이용약관</a>과{" "}
              <a href="/privacy" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의하면 제작을 시작해요.
              제작과 저장은 무료이며 공개할 때 <Link href="/service/pricing">구독</Link>을 선택해요.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

function PasswordField({ signup, confirmation = false, disabled }: {
  signup: boolean; confirmation?: boolean; disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const id = confirmation ? "confirmation" : "password";
  const label = confirmation ? "비밀번호 확인" : "비밀번호";
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input id={id} name={id} type={visible ? "text" : "password"}
          autoComplete={signup ? "new-password" : "current-password"}
          placeholder={confirmation ? "비밀번호를 한 번 더 입력해 주세요" : signup ? "6자 이상" : "비밀번호 입력"}
          minLength={signup ? 6 : undefined} required disabled={disabled} />
        <Button type="button" size="icon" variant="ghost" disabled={disabled}
          aria-label={label + (visible ? " 숨기기" : " 보기")} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </Button>
      </div>
    </div>
  );
}

function GoogleMark() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.03 46.98 31.86 46.98 24.55Z"/><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.77-4.59l-7.98-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>;
}
