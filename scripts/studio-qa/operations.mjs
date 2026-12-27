// Run only with the local demo tenant. Set MODU_ADMIN_UIDS=ops-local-demo-admin on the Next server.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { browser, base, pageFor, login, errors } from "./session.mjs";
import { widths } from "./actions.mjs";

assert.equal(process.env.MODU_UX_QA, "1");
assert.equal(process.env.FIREBASE_PROJECT_ID, "demo-woori");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
assert.equal(new URL(base).hostname, "127.0.0.1");
const app = initializeApp({ projectId: "demo-woori" });
const auth = getAuth(app),
  db = getFirestore(app);
const dir = ".local/modu-qa/ops";
const email = "operator@example.test";
const uid = "ops-local-demo-admin";
const page = await pageFor(1440, 900);
const button = (name, root = page) => root.getByRole("button", { name, exact: true });
async function shot(name, width) {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 930 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  if ([320, 390, 768, 1440].includes(width))
    await page.screenshot({
      path: dir + "/" + name + "-" + width + ".jpg",
      quality: 88,
      animations: "disabled",
    });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
    name + " " + width,
  );
  assert.deepEqual(
    await page
      .locator(".ops-panel, .ops-row, .ops-stats, .mp-offer")
      .evaluateAll((nodes) => nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className)),
    [],
  );
}
const key = "qa-" + Date.now().toString(36);
try {
  await mkdir(dir, { recursive: true });
  await page.goto("/service/pricing");
  await page.locator(".mp-offer s").waitFor();
  assert.match(await page.locator(".mp-offer s").innerText(), /19,800원/);
  assert.match(await page.locator(".mp-offer strong").innerText(), /첫 달 무료/);
  for (const w of widths) await shot("pricing", w);
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("Pricing", widths);
  const operator = await auth.getUser(uid).catch(async (e) => {
    if (e.code !== "auth/user-not-found") throw e;
    return await auth.createUser({ uid, email, emailVerified: true, displayName: "테스트 운영자" });
  });
  if (!operator.providerData.some((d) => d.providerId === "google.com")) {
    await auth.updateUser(uid, {
      providerToLink: {
        providerId: "google.com",
        uid: "ops-test-oauth",
        email,
        displayName: "테스트 운영자",
      },
    });
  }
  const account = key + "@example.test";
  await auth.createUser({ uid: key, email: account });
  const now = Date.now(),
    day = 86400000;
  await db
    .doc("subscriptions/" + key)
    .set({
      plan: "paid",
      version: 2,
      start: now - 27 * day,
      end: now + 3 * day,
      renew: false,
      paymentId: key,
    });
  await db
    .doc("refundRequests/" + key)
    .set({
      uid: key,
      paymentId: key,
      id: crypto.randomUUID(),
      status: "pending",
      requested: now,
      reason: "테스트 환불 신청",
      amount: 1980,
    });
  await login(page, "/dashboard/editor", "operator");
  await page.goto("/dashboard/subscription");
  await page.locator(".mp-manage .mp-card").waitFor();
  assert.doesNotMatch(await page.locator("main").innerText(), /UID|ops-local-demo-admin/);
  await page.getByRole("link", { name: "운영 관리" }).click();
  await page.locator(".ops-stats").waitFor();
  for (const w of widths) await shot("overview", w);
  await page.setViewportSize({ width: 390, height: 844 });
  const pager = page.locator(".ops-list footer");
  if (await button("다음", pager).count()) {
    await button("다음", pager).click();
    await pager.getByText("2쪽").waitFor();
    await button("이전", pager).click();
    await pager.getByText("1쪽").waitFor();
  }
  const metric = (label) => page.locator(".ops-stats button").filter({ hasText: label });
  const filter = async (label) => {
    await metric(label).click();
    await page.locator(".ops-list h2").getByText(label, { exact: true }).waitFor();
  };
  const row = page.locator(".ops-row").filter({ hasText: account });
  const panel = page.locator(".ops-panel");
  const close = async () => {
    await button("닫기", panel).click();
    await panel.waitFor({ state: "detached" });
  };
  const saved = async (action) => {
    await panel.locator(".ops-saved").filter({ hasText: action }).waitFor();
    await page.locator(".ops-list[aria-busy=false]").waitFor({ state: "attached" });
  };
  const doAction = async (action, note) => {
    await button(action, panel).click();
    await panel.locator("textarea").fill(note);
    if (action === "환불 지급 확인") {
      await button(action + " 확정", panel).click();
      assert(await panel.locator("input:invalid").count());
      await panel.locator("input[type=checkbox]").check();
    }
    await button(action === "내부 메모" ? "메모 저장" : action + " 확정", panel).click();
    await saved(action);
  };
  await filter("7일 내 이용 기한");
  await row.waitFor();
  await filter("환불 검토");
  await row.click();
  await panel.waitFor();
  await doAction("내부 메모", "고객 요청 확인");
  await panel.getByText("고객 요청 확인").waitFor();
  assert.equal((await db.doc("subscriptions/" + key).get()).get("version"), 2);
  for (const w of widths) await shot("detail", w);
  await doAction("환불 승인", "남은 기간 승인");
  await close();
  await row.waitFor({ state: "detached" });
  await filter("지급 대기");
  await row.click();
  await page.setViewportSize({ width: 320, height: 780 });
  await doAction("환불 지급 확인", "지급 확인 테스트");
  await close();
  await page.getByRole("searchbox").fill(account);
  await button("조회").click();
  await doAction("지원 이용권 지급", "서비스 점검 보상");
  await doAction("공개 제한", "점검 중");
  await close();
  await filter("공개 제한");
  await row.click();
  await doAction("제한 해제", "점검 완료");
  await close();
  await page.locator("select").selectOption("support");
  await row.waitFor();
  assert.equal((await db.doc("refundRequests/" + key).get()).get("status"), "settled");
  assert.deepEqual(errors, []);
  console.log(
    "PASS admin filters, note, approval, payout confirmation, grant, restrict, restore and UID removal",
  );
} catch (e) {
  console.error(
    "Location",
    page.url(),
    (
      await page
        .locator("main")
        .innerText()
        .catch(() => "")
    ).slice(0, 230),
  );
  await page.screenshot({ path: dir + "/debug.jpg" });
  throw e;
} finally {
  await browser.close();
  await db.terminate();
}
