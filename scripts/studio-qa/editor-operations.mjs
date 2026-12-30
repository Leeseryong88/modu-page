// Real Google provider in the local Auth emulator. Only the dashboard
// read models are fixtures here. operations.mjs exercises the actual APIs.
import assert from "node:assert/strict";
import { auth, base, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import { capture, monitorServerErrors } from "./editor-actions.mjs";
import { chooseGoogleAccount } from "./session.mjs";

const now = Date.now();
const stats = {
  pendingSupport: 2,
  newQuotes: 2,
  newReports: 1,
  priorityReports: 1,
  at: now,
  members: 1234,
  trials: 150,
  restricted: 4,
  ending: 7,
  pending: 2,
  approved: 1,
  pendingAmount: 2 * 9900,
  approvedAmount: 9900,
};
const list = (filter) =>
  Array.from({ length: filter === "pending" ? 2 : 4 }, (_, i) => ({
    uid: "demo-" + i,
    email: ["studio", "garden", "studio-office", "project"][i] + "@example.test",
    publicName: ["햇살 사진관", "소담 플라워", "아뜰리에 스튜디오", "마음 요가"][i],
    slug: ["sunlight", "sodam-flower", "atelier", "maeum-yoga"][i],
    live: i !== 2,
    publishedAt: new Date(now - i * 86400000).toISOString(),
    state: i ? "trial" : "paid",
    renew: false,
    version: 1,
    agreedAt: now,
    end: now + 86400000 * (i + 3),
    refund: filter === "pending" ? { status: "pending", requested: now, amount: 9900, paidAmount: 9900 } : undefined,
  }));
const quote = (reports) => ({
  id: "demo",
  name: "햇살 사진관",
  services: reports ? ["게시물 신고"] : ["맞춤 홈페이지 제작", "도메인 연결"],
  createdAt: now,
  stage: "new",
  note: "",
  contact: "studio@example.test",
  message: reports
    ? "게시물을 확인해 주세요."
    : "사진관의 촬영 예약을 받을 수 있는 홈페이지를 만들고 싶어요.",
  ...(reports ? { report: { priority: "우선 확인", slug: "sunlight", current: "same" } } : {}),
});
const admin = "/dashboard/admin";

async function test(size, allowed = true) {
  const [width] = size,
    mobile = width < 1000,
    user = identity(),
    ctx = await contextAt(size);
  const p = await ctx.newPage(),
    errors = [],
    calls = [];
  const nav = p.locator((mobile ? ".manager-drawer" : ".manager-rail") + " .ops-nav");
  const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
  const show = async () => {
    if (mobile && !(await nav.isVisible())) await tap(p.getByRole("button", { name: "운영 메뉴 열기" }));
    await nav.waitFor();
  };
  const link = (id) => nav.locator('[data-view="' + id + '"]');
  const navigate = async (id, title) => {
    await show();
    await tap(link(id));
    await p.locator("main h1").filter({ hasText: title }).waitFor();
    if (mobile) await nav.waitFor({ state: "hidden" });
    else await nav.locator('[data-view="' + id + '"][aria-current=page]').waitFor();
  };
  const check = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    assert.deepEqual(
      await p.evaluate(() => {
        const targets = document.querySelectorAll(
          "html, .manager-main,.ops-stats,.ops-row,.ops-list,.ops-nav a,.qm-content,.tb-box,.ops-head",
        );
        return Array.from(targets)
          .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          .map((el) => [el.className || el.tagName, el.scrollWidth - el.clientWidth]);
      }),
      [],
      name + " " + width,
    );
    if ([320, 390, 1024, 1440].includes(width)) {
      await p.locator(".manager-account span").evaluateAll((els) =>
        els.forEach((el) => {
          el.textContent = "demo@example.test";
          el.removeAttribute("title");
        }),
      );
      await capture(p, "ops-" + name + "-" + width);
    }
  };
  let stage = "auth";
  try {
    p.on("pageerror", (err) => errors.push(err.name));
    monitorServerErrors(ctx, errors);
    if (allowed) {
      const uid = "ops-local-demo-admin";
      await auth.createUser({ uid, email: user.email, emailVerified: true });
      await auth.updateUser(uid, {
        providerToLink: {
          providerId: "google.com",
          uid: crypto.randomUUID(),
          email: user.email,
          displayName: "운영자",
        },
      });
    }
    await p.route(base + "/api/admin", (route) => {
      const { action, filter, reports } = route.request().postDataJSON();
      calls.push(action);
      const json =
        action === "overview"
          ? stats
          : action === "list"
            ? { items: list(filter) }
            : action === "quotes"
              ? { items: [quote(reports)] }
              : null;
      return route.fulfill({ json, status: json && allowed ? 200 : 403 });
    });
    await p.route(base + "/api/admin/toss-test", (route) => {
      calls.push("billing");
      return route.fulfill({ json: { stage: "empty", registered: false } });
    });
    await p.goto("/login?next=" + encodeURIComponent(admin));
    await chooseGoogleAccount(p, user.email.split("@")[0]);
    const consent = p.locator(".mp-consent");
    await consent.waitFor();
    for (const input of await consent.locator("input").all()) await input.check();
    await consent.locator(".mp-primary").click();
    if (!allowed) {
      for (const path of ["", "/quotes", "/reports", "/billing", "/support"]) {
        if (path) await p.goto(admin + path);
        await p.locator(".ops-denied [role=alert]").waitFor();
        assert.equal(await p.locator(".ops-nav").count(), 0);
        assert.deepEqual(calls, []);
      }
      assert.deepEqual(errors, []);
      console.log("PASS admin restricted for ordinary member");
      return;
    }
    stage = "members";
    await p.locator(".ops-row").first().waitFor();
    await p.locator(".ops-stats button").first().waitFor();
    assert.equal(await p.locator(".ops-stats button").count(), 4);
    await check("members");
    await show();
    await link("support").getByText("답변 대기 2건").waitFor();
    await link("refunds").getByText("처리 대기 3건").waitFor();
    await link("reports").getByText("우선 확인 1건").waitFor();
    assert.equal(await nav.locator("a[aria-current=page]").getAttribute("data-view"), "members");
    if (mobile) await check("drawer");
    else {
      const [rail, main] = await Promise.all([nav.boundingBox(), p.locator("main").boundingBox()]);
      assert.ok(rail.x + rail.width <= main.x);
    }
    stage = "sites";
    await navigate("sites", "회원 홈페이지");
    await p.locator(".ops-time").first().getByText(/발행/).waitFor();
    assert.equal(await p.locator(".ops-stats").count(), 0);
    await check("sites");
    stage = "refunds";
    await navigate("refunds", "환불 관리");
    await p
      .locator(".ops-time")
      .first()
      .getByText(/9,900원/)
      .waitFor();
    assert.equal(await p.locator(".ops-stats button").count(), 2);
    await check("refunds");
    stage = "quotes";
    await navigate("quotes", "제작 견적 문의");
    await tap(p.locator(".qm-entry summary"));
    await check("quotes");
    const note = p.locator(".qm-entry textarea");
    await note.fill("전화 예정");
    await show();
    let warned = false;
    p.once("dialog", (d) => {
      warned = true;
      return d.dismiss();
    });
    await tap(link("reports"));
    assert.equal(warned, true);
    assert.equal(await note.inputValue(), "전화 예정");
    if (mobile) await p.keyboard.press("Escape");
    await note.fill("");
    stage = "reports";
    await navigate("reports", "게시물 신고");
    await tap(p.locator(".qm-entry summary"));
    assert.equal(
      await p.getByRole("link", { name: "게시자 연락·공개 관리" }).getAttribute("href"),
      admin + "?site=sunlight",
    );
    await check("reports");
    stage = "billing";
    await navigate("billing", "토스 결제 테스트");
    await p.locator('.tb-box[aria-busy="false"]').waitFor();
    await check("billing");
    stage = "return";
    await show();
    await tap(nav.locator(".ops-return"));
    await p.waitForURL(base + "/dashboard");
    // The shell appears before the dashboard has loaded the user's site.
    // Wait for the actual response before closing and removing this account.
    await p.locator(".manager-main .home-empty a[href='/dashboard/editor']").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS operations", width, "6 areas, guard, badges, no overflow, return");
  } catch (e) {
    console.error("FAIL operations", width, stage, String(e.message).slice(0, 350), errors);
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  if (!selected.length || selected.includes(0)) await test([390, 844], false);
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await test(size);
} finally {
  await closeQA();
}
