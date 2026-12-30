"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { firebaseClient, firebaseConfigured } from "@/lib/firebase-client";
import { isGoogleSignIn } from "@/lib/google-auth";
import { clearEditorData } from "@/lib/editor-recovery";
import { clearExampleStart } from "@/lib/example-start";
import { authReturnPath } from "@/lib/start-path";
import { Consent } from "./consent";
import { Button } from "./ui/button";
type AuthState = {
  agreed?: boolean;
  admin?: boolean;
  user: User | null;
  loading: boolean;
  error: string;
  logout: () => Promise<void>;
};
const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  error: "",
  logout: async () => {},
});
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Omit<AuthState, "logout">>({
    user: null,
    loading: firebaseConfigured,
    error: "",
  });
  useEffect(() => {
    if (!firebaseConfigured) return;
    let generation = 0;
    const { auth } = firebaseClient();
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      const current = ++generation;
      if (!user) {
        setState({ user: null, loading: false, error: "" });
        return;
      }
      setState((previous) =>
        previous.user?.uid === user.uid ? previous : { user: null, loading: true, error: "" },
      );
      try {
        const resultToken = await user.getIdTokenResult();
        if (current !== generation || user !== auth.currentUser) return;
        if (!isGoogleSignIn(resultToken.signInProvider)) {
          // Retire old sessions without deleting this user's unsynced drafts.
          await fetch("/api/session", { method: "DELETE" }).catch(() => {});
          if (current === generation && user === auth.currentUser) await signOut(auth);
          return;
        }
        const response = await fetch("/api/session", {
          method: "POST",
          headers: { Authorization: `Bearer ${resultToken.token}` },
        });
        if (!response.ok) throw new Error((await response.json()).error);
        const result = await response.json();
        if (current === generation)
          setState({
            user,
            agreed: result.agreed === true,
            admin: result.admin === true,
            loading: false,
            error: "",
          });
      } catch (e) {
        if (current === generation)
          setState({
            user: null,
            loading: false,
            error: e instanceof Error ? e.message : "로그인을 확인하지 못했어요.",
          });
      }
    });
    return () => {
      generation++;
      unsubscribe();
    };
  }, []);
  async function logout() {
    const res = await fetch("/api/session", { method: "DELETE" });
    if (!res.ok) throw new Error("로그아웃하지 못했어요. 다시 시도해주세요.");
    clearExampleStart();
    if (state.user) {
      const uid = state.user.uid;
      clearEditorData(uid);
      await import("@/lib/start-photo").then(({ clearStartData }) => clearStartData(uid)).catch(() => {});
    }
    await signOut(firebaseClient().auth);
  }
  return <AuthContext.Provider value={{ ...state, logout }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  return useContext(AuthContext);
}
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, error, agreed, logout } = useAuth();
  const router = useRouter();
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (user) {
      wasSignedIn.current = true;
      return;
    }
    if (!firebaseConfigured || loading || error) return;
    // A sign-out from this dashboard goes home. New visitors keep the selected template.
    const next = authReturnPath(window.location.pathname + window.location.search);
    router.replace(wasSignedIn.current ? "/" : `/login?next=${encodeURIComponent(next)}`);
  }, [user, loading, error, router]);
  if (!firebaseConfigured)
    return (
      <div className="state-panel">
        <h1>서비스 연결을 준비하고 있어요.</h1>
        <p>현재는 회원가입과 홈페이지 저장을 이용할 수 없어요. 관리자에게 문의해주세요.</p>
        <Button asChild variant="outline">
          <Link href="/">메인으로 돌아가기</Link>
        </Button>
      </div>
    );
  if (error)
    return (
      <div className="state-panel" role="alert">
        <h1>로그인을 확인하지 못했어요.</h1>
        <p>{error}</p>
        <Button onClick={() => location.reload()}>다시 시도</Button>
      </div>
    );
  if (loading || !user)
    return (
      <div className="state-panel" role="status" aria-busy="true">
        <span className="spinner" />
        로그인을 확인하고 있어요.
      </div>
    );
  if (!agreed) return <Consent email={user.email ?? ""} logout={logout} />;
  return children;
}
