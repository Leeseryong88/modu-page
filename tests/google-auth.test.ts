import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  for (const key of ["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "STORAGE_BUCKET", "APP_ID"]) {
    process.env[`NEXT_PUBLIC_FIREBASE_${key}`] = "demo-test";
  }
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "false";
  return { popup: vi.fn(), signup: vi.fn(), login: vi.fn(), reset: vi.fn(), auth: { name: "test-auth" } };
});
vi.mock("firebase/auth", async importOriginal => ({
  ...await importOriginal<typeof import("firebase/auth")>(),
  getAuth: () => mocks.auth,
  signInWithPopup: mocks.popup,
  createUserWithEmailAndPassword: mocks.signup,
  signInWithEmailAndPassword: mocks.login,
  sendPasswordResetEmail: mocks.reset,
}));
vi.mock("firebase/app", () => ({ getApps: () => [{}], getApp: () => ({}) }));
vi.mock("firebase/storage", () => ({ getStorage: () => ({}) }));
import { authMessage, requestPasswordReset, signInWithEmail, signInWithGoogle, signUpWithEmail } from "@/lib/firebase-client";
beforeEach(() => { vi.clearAllMocks(); });

describe("Email authentication", () => {
  it("uses the same auth session and preserves whitespace in passwords", async () => {
    const email = " owner@example.test ";
    const password = " DemoPassword1! ";
    await signUpWithEmail(email, password);
    expect(mocks.signup).toHaveBeenCalledWith(mocks.auth, email.trim(), password);
    expect(mocks.login).not.toHaveBeenCalled();
    await signInWithEmail(email, password);
    expect(mocks.login).toHaveBeenCalledWith(mocks.auth, email.trim(), password);
  });

  it("shows the same login error for unknown emails and incorrect passwords", () => {
    const message = authMessage({ code: "auth/invalid-credential" });
    expect(message).toContain("비밀번호");
    expect(authMessage({ code: "auth/user-not-found" })).toBe(message);
    expect(authMessage({ code: "auth/wrong-password" })).toBe(message);
  });

  it("does not disclose missing accounts during password reset but propagates network failures", async () => {
    mocks.reset.mockRejectedValueOnce({ code: "auth/user-not-found" });
    await expect(requestPasswordReset(" owner@example.test ")).resolves.toBeUndefined();
    expect(mocks.reset).toHaveBeenCalledWith(mocks.auth, "owner@example.test");
    const error = { code: "auth/network-request-failed" };
    mocks.reset.mockRejectedValueOnce(error);
    await expect(requestPasswordReset("owner@example.test")).rejects.toEqual(error);
  });
});

describe("Google authentication", () => {
  it("opens Google account selection without requesting extra scopes", async () => {
    mocks.popup.mockResolvedValue({ user: { uid: "existing-owner" } });
    await expect(signInWithGoogle()).resolves.toEqual({ user: { uid: "existing-owner" } });
    const [auth, provider] = mocks.popup.mock.calls[0];
    expect(auth).toBe(mocks.auth); expect(provider.providerId).toBe("google.com");
    expect(provider.getCustomParameters()).toEqual({ prompt: "select_account" });
    expect(provider.getScopes()).not.toContain("https://www.googleapis.com/auth/contacts.readonly");
  });
  it.each(["auth/popup-closed-by-user", "auth/popup-blocked", "auth/unauthorized-domain", "auth/operation-not-allowed", "auth/account-exists-with-different-credential"])("keeps authentication failures visible: %s", async code => {
    mocks.popup.mockRejectedValue({ code }); await expect(signInWithGoogle()).rejects.toEqual({ code });
    expect(authMessage({ code })).not.toBe(authMessage({ code: "unknown" }));
  });
});
