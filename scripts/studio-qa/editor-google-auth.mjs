// Only real local Firebase popup credentials and local Auth emulator sessions.
import assert from "node:assert/strict";
import { auth, base, cleanup, closeQA, contextAt, db, identity, sizes } from "./editor-fixtures.mjs";
import { chooseGoogleAccount } from "./session.mjs";
import { capture } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size;
  const user = identity(),
    ctx = await contextAt(size),
    p = await ctx.newPage();
  const errors = [],
    passwordCalls = [];
  const next = "/dashboard?from=signup";
  const button = p.locator(".auth-card .google-auth-button:enabled");
  const cookies = async () => (await ctx.cookies(base)).filter((c) => c.name === "__session");
  let stage = "login";
  const checkPage = async (mode) => {
    await p.waitForURL((u) => u.pathname === "/" + mode);
    await button.waitFor();
    const signup = mode === "signup";
    assert.equal(new URL(p.url()).pathname, "/" + mode);
    assert.equal(await button.innerText(), signup ? "Google로 가입하기" : "Google로 로그인");
    assert.equal(await p.locator("input,.auth-card form,a[href^='/reset-password']").count(), 0);
    assert.doesNotMatch(await p.locator("main").innerText(), /아이디|비밀번호|이메일로 (가입|로그인)/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    const issues = await accessibilityIssues(p);
    if (issues.length) console.error("ACCESS", mode, width, JSON.stringify(issues).slice(0, 650));
    assert.deepEqual(issues, []);
    if ([320, 390, 1440].includes(width)) await capture(p, "google-" + mode + "-" + width);
  };
  try {
    p.on("pageerror", (e) => errors.push(e.name));
    ctx.on("request", (r) => {
      if (/accounts:(signUp|signInWithPassword|sendOobCode|resetPassword)/.test(r.url()))
        passwordCalls.push(r.method());
    });
    await p.goto("/reset-password?next=" + encodeURIComponent(next));
    await checkPage("login");
    assert.equal(new URL(p.url()).searchParams.get("next"), next);
    stage = "signup";
    await p.getByRole("link", { name: "회원가입", exact: true }).click();
    await checkPage("signup");
    if (width === 390) {
      stage = "cancel";
      const [popup] = await Promise.all([p.waitForEvent("popup"), button.click()]);
      await popup.waitForURL("http://127.0.0.1:9099/**");
      await popup.close();
      await p.locator(".auth-card [role=alert]").waitFor();
      await button.waitFor();
      assert.equal((await cookies()).length, 0);
    }
    stage = "consent";
    await chooseGoogleAccount(p, user.email.split("@")[0]);
    const form = p.locator(".mp-consent");
    await form.waitFor();
    await p.waitForURL(base + next);
    assert.equal((await cookies()).length, 0);
    const submit = form.locator(".mp-primary");
    const checks = await form.getByRole("checkbox").all();
    assert.equal(checks.length, 3);
    for (const checkbox of checks) {
      assert.ok(await submit.isDisabled());
      await checkbox.check();
    }
    await submit.click();
    await p.locator(".home-empty").waitFor();
    assert.equal((await cookies()).length, 1);
    const account = await auth.getUserByEmail(user.email);
    assert.equal(account.providerData[0].providerId, "google.com");
    const ref = db.doc("agreements/" + account.uid);
    const first = (await ref.get()).data();
    assert.ok(first);
    stage = "logout";
    if (width < 1000) await p.getByRole("button", { name: "관리 메뉴 열기" }).click();
    await p.getByRole("button", { name: "로그아웃", exact: true }).click();
    await p.waitForURL(base + "/");
    assert.equal((await cookies()).length, 0);
    stage = "login again";
    await p.goto("/login?next=" + encodeURIComponent(next));
    await button.waitFor();
    await chooseGoogleAccount(p, user.email.split("@")[0]);
    await p.locator(".home-empty").waitFor();
    assert.equal(p.url(), base + next);
    assert.equal((await cookies()).length, 1);
    assert.equal((await auth.getUserByEmail(user.email)).uid, account.uid);
    assert.deepEqual((await ref.get()).data(), first);
    assert.deepEqual(passwordCalls, []);
    assert.deepEqual(errors, []);
    console.log("PASS Google-only", width, "signup, consent, sign out, login, next, accessibility");
  } catch (e) {
    console.error(
      "FAIL Google-only",
      width,
      stage,
      e.message.replaceAll(user.email, "[account]").slice(0, 360),
      errors,
    );
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
