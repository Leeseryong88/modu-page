import assert from "node:assert/strict";
import { base, browser, errors, pageFor, screen } from "./session.mjs";

const email = `auth-${Date.now()}@example.test`;
const password = " DemoPassword1! ";
const next = "/dashboard?from=signup";
const authHost = "http://127.0.0.1:9099";
const page = await pageFor(375, 812);
page.setDefaultTimeout(45000);
const submit = page.locator(".auth-card button[type=submit]");
const alert = page.locator(".auth-card [role=alert]");
const logout = page.getByRole("button", { name: "로그아웃", exact: true });
async function credentials(value) {
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(value);
}

try {
  // Keep test credentials and reset requests local to the emulators.
  await page.route("**/*", route => {
    const origin = new URL(route.request().url()).origin;
    return [base, authHost].includes(origin) ? route.continue() : route.abort();
  });
  await page.goto("/login?next=" + encodeURIComponent(next));
  await page.locator("#email:enabled").waitFor();
  await screen(page, "_email-login", true);
  await page.getByRole("link", { name: "회원가입" }).click();
  await page.locator("#confirmation:enabled").waitFor();
  await screen(page, "_email-signup", true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await credentials(password);
  await page.locator("#confirmation").fill("mismatch");
  await submit.click();
  await alert.filter({ hasText: "일치하지" }).waitFor();
  await page.locator("#confirmation").fill(password);
  await submit.click();
  await page.waitForURL(base + next);
  const consent = page.locator(".mp-consent");
  await consent.getByText(email).waitFor();
  for (const box of await consent.getByRole("checkbox").all()) await box.check();
  await consent.locator(".mp-primary").click();
  await logout.waitFor();
  assert.equal(page.url(), base + next);
  assert.ok((await page.context().cookies()).some(cookie => cookie.name === "__session"));
  await logout.click();
  await page.waitForURL(base + "/");
  console.log("Signup, consent, session, return path and logout passed");

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/signup");
  await page.locator("#email:enabled").waitFor();
  await screen(page, "_email-desktop", true);
  await credentials(password);
  await page.locator("#confirmation").fill(password);
  await submit.click();
  await alert.filter({ hasText: "이미 가입" }).waitFor();
  await page.getByRole("link", { name: "로그인", exact: true }).click();
  await page.getByRole("button", { name: "이메일로 로그인" }).waitFor();
  await credentials("wrong-password");
  await submit.click();
  await alert.filter({ hasText: "맞지 않아요" }).waitFor();
  await credentials(password);
  await submit.click();
  await logout.waitFor();
  await logout.click();
  await page.waitForURL(base + "/");
  console.log("Duplicate signup, failed login and returning login passed");

  await page.goto("/login");
  await page.getByRole("link", { name: "비밀번호 찾기" }).click();
  await page.getByRole("button", { name: "재설정 메일 보내기" }).waitFor();
  await page.locator("#email").fill(email);
  await submit.click();
  await page.locator(".field-success").waitFor();
  const { oobCodes } = await (await fetch(authHost + "/emulator/v1/projects/demo-woori/oobCodes")).json();
  const code = oobCodes.find(item => item.email === email && item.requestType === "PASSWORD_RESET");
  assert.ok(code);
  const newPassword = "ChangedPassword2!";
  const reset = await fetch(authHost + "/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=demo-key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oobCode: code.oobCode, newPassword }),
  });
  assert.ok(reset.ok);
  await page.getByRole("link", { name: "로그인으로 돌아가기" }).click();
  await page.getByRole("button", { name: "이메일로 로그인" }).waitFor();
  await credentials(newPassword);
  await submit.click();
  await logout.waitFor();
  assert.deepEqual(errors, []);
  console.log("Password reset and login with new password passed");
} catch (error) {
  console.error(page.url(), await page.locator("[role=alert]").allTextContents());
  await screen(page, "_email-failure", true);
  throw error;
} finally {
  await browser.close();
}
