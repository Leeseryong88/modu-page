"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, LockKeyhole } from "lucide-react";
import { authMessage, firebaseConfigured, signInWithGoogle } from "@/lib/firebase-client";
import { startModeFromPath } from "@/lib/start-path";
import { BRAND } from "@/lib/brand";
import { useAuth, AuthProvider } from "./auth-provider";
import { BrandLogo } from "./site-header";
import { Button } from "./ui/button";
import "@/app/management.css";
import "./google-auth.css";

type AuthProps = { mode: "signup" | "login"; next?: string };

export function AuthForm(props: AuthProps) {
  return (
    <AuthProvider>
      <SignIn key={props.mode} {...props} />
    </AuthProvider>
  );
}

function SignIn({ mode, next = "/dashboard" }: AuthProps) {
  const signup = mode === "signup";
  const query = "?next=" + encodeURIComponent(next);
  const start = startModeFromPath(next);
  const afterAuth = signup ? "가입하면" : "로그인하면";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const { user, loading, error: sessionError } = useAuth();
  const router = useRouter();
  const disabled = busy || loading || !!user || !firebaseConfigured;
  useEffect(() => {
    if (user) router.replace(next);
  }, [user, router, next]);

  async function submit() {
    if (disabled || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand">
        <BrandLogo />
      </div>
      <main id="main" className="auth-layout">
        <aside className="auth-aside">
          <span className="eyebrow">퍼스널 브랜딩 사이트</span>
          <h1>
            {signup ? "내 이름으로 시작하는\n나만의 사이트" : "반가워요.\n홈페이지를 이어서 만들어볼까요?"}
          </h1>
          <p>
            나에게 맞는 디자인을 고르고
            <br />
            완성되면 링크 하나로 공유하세요.
          </p>
          <div className="auth-notes">
            <p>
              <CheckCircle2 size={19} />
              사진과 정보만으로 만드는 홈페이지
            </p>
            <p>
              <CheckCircle2 size={19} />
              원하는 때에 저장하고 이어서 작성
            </p>
            <p>
              <CheckCircle2 size={19} />
              확인한 후, 내 주소로 직접 공개
            </p>
          </div>
          <span className="auth-aside-foot">나의 일을, 나답게 소개하는 곳. {BRAND.name}</span>
        </aside>
        <section className="auth-card" aria-labelledby="auth-title">
          <h2 id="auth-title">
            <span className="auth-icon">
              <LockKeyhole size={21} />
            </span>
            {signup ? "회원가입" : "로그인"}
          </h2>
          <p className="muted">
            {start === "industry"
              ? afterAuth + " 직업이나 업종을 고르는 화면이 열려요."
              : start === "quick"
                ? afterAuth + " 선택한 디자인에 내 이름과 사진을 넣을 수 있어요."
                : next.includes("example=")
                  ? afterAuth + " 선택한 예시를 그대로 편집할 수 있어요."
                  : signup
                    ? "홈페이지를 관리할 Google 계정을 선택해 주세요."
                    : "홈페이지를 만들 때 사용한 이메일과 같은 Google 계정을 선택해 주세요."}
          </p>
          {!firebaseConfigured && (
            <p className="notice" role="alert">
              서비스 연결을 준비 중이에요. 잠시 후 다시 시도해 주세요.
            </p>
          )}
          {(error || sessionError) && (
            <p className="field-error" role="alert">
              {error || sessionError}
            </p>
          )}
          <Button
            className="full-width google-auth-button"
            variant="outline"
            type="button"
            onClick={submit}
            disabled={disabled}
            aria-busy={busy || loading}
          >
            <GoogleMark />
            {busy ? "Google 계정 확인 중…" : signup ? "Google로 가입하기" : "Google로 로그인"}
          </Button>
          {sessionError && (
            <Button variant="ghost" className="full-width" onClick={() => location.reload()}>
              로그인 연결 다시 확인
            </Button>
          )}
          <p className="auth-switch">
            {signup ? (
              <>
                이미 가입하셨나요?<Link href={"/login" + query}>로그인</Link>
              </>
            ) : (
              <>
                처음 오셨나요?<Link href={"/signup" + query}>회원가입</Link>
              </>
            )}
          </p>
          <p className="google-auth-help">
            Google Firebase(미국)에서 계정을 인증해요. 처음 이용할 때{" "}
            <a href="/terms" target="_blank" rel="noopener">
              이용약관
            </a>
            과{" "}
            <a href="/privacy" target="_blank" rel="noopener">
              개인정보 수집·이용
            </a>
            에 동의해 주세요. 제작과 저장은 무료예요. 공개할 때 <Link href="/service/pricing">구독</Link>을
            선택해요.
          </p>
        </section>
      </main>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.03 46.98 31.86 46.98 24.55Z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.77-4.59l-7.98-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
      />
    </svg>
  );
}
