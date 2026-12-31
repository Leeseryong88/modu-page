// Run only with the local demo tenant. Set MODU_ADMIN_UIDS=ops-local-demo-admin on the Next server.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { browser, base, pageFor, login, errors } from "./session.mjs";
import { widths } from "./actions.mjs";
import { mockIframeTransport } from "./editor-popup.mjs";

assert.equal(process.env.MODU_UX_QA, "1");
assert.equal(process.env.FIREBASE_PROJECT_ID, "demo-woori");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, (process.env.MODU_CLOUD_EMULATORS === "1" ? "127.0.0.1:8180" : "127.0.0.1:8080"));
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
  await page.context().route("**/*", route => {
    const origin = new URL(route.request().url()).origin;
    return [base, "http://127.0.0.1:9099"].includes(origin) ? route.continue() : route.abort();
  });
  await mockIframeTransport(page.context(), base);
  await page.goto("/");
  assert.match(await page.title(), /이즈마이페이지 .*코딩 없이 만드는 나만의 홈페이지/);
  assert.equal(
    (await page.locator("h1").first().innerText()).replace(/\s/g, ""),
    "내이름이브랜드가되는곳",
  );
  assert.match(await page.locator(".mp-entry .mp-cta").innerText(), /완성된 사이트 둘러보기/);
  assert.doesNotMatch(await page.locator(".modu-account").innerText(), /시작하기/);
  assert.match(await page.locator('meta[property="og:image"]').getAttribute("content"), /\/images\/ismypage-share-v1\.jpg$/);
  await page.locator(".modu-header .modu-logo svg use").waitFor({ state: "attached" });
  await page.waitForFunction(
    () => document.querySelector(".modu-header .modu-logo svg use")?.getBBox().width > 40,
  );
  for (const w of widths) await shot("ismypage", w);
  await page.goto("/service/pricing");
  await page.locator(".mp-offer b").waitFor();
  assert.equal(await page.locator(".mp-offer").count(), 1);
  assert.match(await page.locator(".mp-offer b").innerText(), /9,900원/);
  assert.doesNotMatch(await page.locator("main").innerText(), /무료 제작/);
  assert.match(await page.locator(".mp-offer strong").innerText(), /첫 달 무료/);
  for (const w of widths) await shot("pricing", w);
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("Pricing", widths);
  assert.match(await page.title(), /이즈마이페이지/);
  assert.match(
    await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href"),
    /mark\.svg/,
  );
  await page.getByRole("link", { name: "견적 문의하기" }).click();
  await page.locator(".quote-layout").waitFor();
  for (const w of widths) await shot("quote", w);
  await page.setViewportSize({ width: 375, height: 810 });
  const customer = key + "@example.test";
  const lead = async (name, contact) => {
    await page.getByLabel("홈페이지 제작", { exact: true }).check();
    await page.getByLabel("개인 도메인 연결", { exact: true }).check();
    await page
      .locator("textarea[name=message]")
      .fill("작은 꽃집의 도메인 연결 및 예약 양식 견적을 문의합니다.");
    await page.locator("input[name=name]").fill(name);
    await page.locator("input[name=contact]").fill(contact);
    await button("견적 요청 보내기").click();
    assert.equal(await page.locator("input[name=consent]:invalid").count(), 1);
    await page.locator("input[name=consent]").check();
    await button("견적 요청 보내기").click();
    await page.locator(".quote-done").waitFor();
  };
  await lead("이메일 의뢰", customer);
  await shot("received", 390);
  await page.goto("/service/quote");
  await lead("전화 의뢰", "010-0000-0000");
  await page.setViewportSize({ width: 1440, height: 900 });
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
  const reviewSlug = "qa-review-" + Date.now().toString(36);
  const publishedAt = new Date().toISOString();
  const reviewContent = {name:"테스트 꽃집",industry:"기타",tagline:"예약 문의",textCover:true};
  await db.doc("sites/"+key).set({ownerId:key,slug:reviewSlug,status:"published",publishedAt,firstPublishedAt:publishedAt,published:reviewContent,draft:{...reviewContent,name:"비밀 초안"},revision:1});
  await db.doc("publicSites/"+reviewSlug).set({ownerId:key,slug:reviewSlug,content:reviewContent,publishedAt,firstPublishedAt:publishedAt});
  await db.doc("slugs/"+reviewSlug).set({ownerId:key});
  await page.goto("/service/report?site="+reviewSlug);
  await page.locator('select[name=reason]').selectOption("사칭·사기");
  await page.locator("textarea[name=message]").fill("첫 화면의 업체 이름에 대한 신고입니다.");
  await page.locator("input[name=contact]").fill("visitor@example.test");
  await page.locator("input[name=consent]").check();
  await button("신고 접수하기").click();
  await page.getByText("신고가 접수됐어요").waitFor();
  assert((await db.doc("publicSites/"+reviewSlug).get()).exists);
  await db.doc("subscriptions/" + key).set({
    plan: "paid",
    version: 2,
    start: now - 27 * day,
    end: now + 3 * day,
    renew: false,
    paymentId: key,
  });
  await db.doc("refundRequests/" + key).set({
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
  await page.locator(".mp-manage .mp-card").first().waitFor();
  assert.doesNotMatch(await page.locator("main").innerText(), /UID|ops-local-demo-admin/);
  await page.getByRole("link", { name: "운영 관리" }).click();
  await page.locator(".ops-stats").waitFor();
  async function showMenu() {
    const toggle=button("운영 메뉴 열기");
    if (await toggle.isVisible() && !await page.locator(".manager-drawer").isVisible()) await toggle.click();
    await page.locator(".ops-nav:visible").waitFor();
  }
  async function navigate(area) {
    await showMenu();
    await page.locator('.ops-nav:visible [data-view="'+area+'"]').click();
    await page.locator('.manager-rail .ops-nav [data-view="'+area+'"][aria-current="page"]').waitFor({state:"attached"});
    await page.locator(".manager-drawer").waitFor({state:"detached"});
  }
  const quoteLink=page.getByRole("link",{name:/제작 견적 문의/});
  await quoteLink.getByText("신규 2건").waitFor();
  await quoteLink.click();
  await button("신규 접수").click();
  const emailEntry = page.locator(".qm-entry").filter({ hasText: "이메일 의뢰" });
  const phoneEntry = page.locator(".qm-entry").filter({ hasText: "전화 의뢰" });
  await phoneEntry.locator("summary").click();
  assert.equal(
    await phoneEntry.getByRole("link", { name: "전화하기" }).getAttribute("href"),
    "tel:01000000000",
  );
  await phoneEntry.locator("summary").click();
  await emailEntry.locator("summary").click();
  assert.ok(
    (await emailEntry.getByRole("link", { name: "메일 쓰기" }).getAttribute("href")).startsWith(
      "mailto:" + customer + "?",
    ),
  );
  await emailEntry.locator("select").selectOption("consulting");
  await emailEntry.locator("textarea").fill("조건 안내 완료, 다음 주 재연락");
  for (const w of widths) await shot("quote-admin", w);
  await page.setViewportSize({ width: 390, height: 844 });
  await button("상태와 메모 저장", emailEntry).click();
  await emailEntry.waitFor({ state: "detached" });
  await page.reload();
  await button("상담 중").click();
  await emailEntry.locator("summary").click();
  assert.equal(await emailEntry.locator("textarea").inputValue(), "조건 안내 완료, 다음 주 재연락");
  await showMenu();
  await quoteLink.getByText("신규 1건").waitFor();
  await navigate("sites");
  const publishedLink=page.getByRole("link",{name:/테스트 꽃집 홈페이지 보기/});
  await publishedLink.waitFor();
  assert.equal(await publishedLink.getAttribute("href"),base+"/"+reviewSlug);
  assert.doesNotMatch(await page.locator("main").innerText(),/비밀 초안/);
  await navigate("reports");
  await button("우선 확인").click();
  await page.locator('button[aria-pressed="true"]').filter({hasText:"우선 확인"}).waitFor();
  await page.getByText(/신고 당시와 같은 공개본/).first().waitFor();
  await page.locator(".qm-entry").filter({hasText:reviewSlug}).locator("summary").click();
  await page.getByText(/긴급 확인/).first().waitFor();
  assert.equal(await page.getByRole("link",{name:"공개본 보기"}).getAttribute("href"),base+"/"+reviewSlug);
  const manage=await page.getByRole("link",{name:"게시자 연락·공개 관리"}).getAttribute("href");
  await page.goto(manage);
  await page.locator(".ops-panel").getByText("회원에게 메일 쓰기").waitFor();
  const memberPanel = page.locator(".ops-panel");
  for (const to of [reviewSlug + "-new", reviewSlug]) {
    await button("주소 변경", memberPanel).click();
    const dialog = page.locator(".address-dialog");
    await dialog.getByLabel("새 주소", {exact:true}).fill(to);
    await dialog.getByText("사용할 수 있는 주소예요.").waitFor();
    assert(await button("새 주소로 변경", dialog).isDisabled());
    await dialog.getByLabel("변경 사유").fill("회원 요청으로 주소 수정");
    await shot("change-address", 390);
    await button("새 주소로 변경", dialog).click();
    await dialog.waitFor({ state: "detached" });
    await memberPanel.locator(".ops-saved").filter({ hasText: "홈페이지 주소 변경 완료" }).waitFor();
    await memberPanel.locator('a[href="' + base + "/" + to + '"]').waitFor();
    assert.equal((await db.doc("sites/" + key).get()).get("slug"), to);
  }
  assert.equal(await memberPanel.locator(".mp-log").filter({hasText:"회원 요청으로 주소 수정"}).count(), 2);
  console.log("PASS operator address switch, immediate restore and audit history");
  await button("닫기",page.locator(".ops-panel")).click();
  await page.goto("/dashboard/admin");
  await page.locator(".ops-stats").waitFor();
  console.log("PASS report form, auto-triage, live link, private draft isolation, member review and contact");
  console.log(
    "PASS public price, quote, consent, receipt, operator badge, mail, phone, status and private note",
  );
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
  await navigate("refunds");
  await filter("환불 검토");
  await row.click();
  await panel.waitFor();
  assert.equal(await button("이용 기간 수정", panel).count(), 0);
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
  await navigate("members");
  await page.getByRole("searchbox").fill(account);
  await button("조회").click();
  await doAction("지원 이용권 지급", "서비스 점검 보상");
  const sub = db.doc("subscriptions/" + key);
  const original = (await sub.get()).get("end");
  const edit = button("이용 기간 수정", panel);
  const confirm = button("이용 기간 수정 확정", panel);
  await edit.click();
  await panel.locator("textarea").fill("오픈 일정 변경");
  assert.equal(await confirm.isDisabled(), true);
  await button("+30일", panel).click();
  for (const w of widths) await shot("period", w);
  await confirm.click();
  await saved("이용 기간 수정");
  assert.equal((await sub.get()).get("end"), Math.floor((original + 30 * day) / 60000) * 60000);
  await panel.locator(".mp-log").filter({ hasText: "오픈 일정 변경" }).getByText(/→/).waitFor();
  await edit.click();
  const targetDay = new Date(now + 12 * day + 9 * 3600000).toISOString().slice(0, 10);
  await panel.getByLabel("종료 날짜").fill(targetDay);
  await panel.getByLabel("종료 시각").fill("19:35");
  await panel.locator("textarea").fill("고객 요청 기한 정정");
  assert.equal(await confirm.isDisabled(), true);
  await panel.getByLabel(/이용 기간이 짧아지는/).check();
  await shot("period-confirm", 320);
  await confirm.click();
  await saved("이용 기간 수정");
  assert.equal((await sub.get()).get("end"), Date.parse(targetDay + "T19:35:00+09:00"));
  assert.equal((await db.doc("publicSites/" + reviewSlug).get()).exists, false);
  console.log("PASS period extension, KST correction, reason, confirmation, history and private site");
  await doAction("공개 제한", "점검 중");
  assert.equal(await edit.count(), 0);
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
