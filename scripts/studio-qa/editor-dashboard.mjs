// The management area shares the same navigation on all customer pages.
// Use only disposable users. Never store account identifiers in screenshots.
import assert from "node:assert/strict";
import {
  authenticate,
  base,
  begin,
  cleanup,
  closeQA,
  contextAt,
  db,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { capture, field, go, publish, review, saved, step } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

async function check(size) {
  const [width] = size,
    phone = width < 1000,
    user = identity(),
    ctx = await contextAt(size);
  const p = await ctx.newPage(),
    errors = [];
  const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
  p.on("pageerror", (err) => errors.push(err.name));
  const main = p.locator(".manager-main");
  const nav = p.locator((phone ? ".manager-drawer" : ".manager-rail") + " .manager-links");
  const drawer = p.locator(".manager-drawer");
  const button = (name) => p.getByRole("button", { name, exact: true });
  let stage = "begin";
  const shoot = async (name) => {
    await p.locator(".manager-account span").evaluateAll((els) =>
      els.forEach((e) => {
        e.textContent = "demo@example.test";
        e.removeAttribute("title");
      }),
    );
    await capture(p, "dashboard-" + name + "-" + width);
  };
  async function layout(axe = false) {
    await p.evaluate(() => document.fonts.ready);
    const issues = await p.evaluate(() => {
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("page");
      for (const el of document.querySelectorAll(
        ".manager-main,.manager-links,.manager-account,.home-content,.home-actions,.home-setting,.home-url,.dialog-content,.manager-main .button,.manager-links a",
      )) {
        if (!el.getClientRects().length) continue;
        const bounds = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 2 || bounds.left < -1 || bounds.right > innerWidth + 1)
          bad.push(el.className + " " + Math.round(bounds.width) + "/" + el.scrollWidth);
      }
      return bad;
    });
    assert.deepEqual(issues, [], stage);
    if (axe) assert.deepEqual(await accessibilityIssues(p), [], "accessibility " + stage);
  }
  async function showMenu() {
    if (phone) await tap(button("관리 메뉴 열기"));
    await nav.waitFor();
    assert.equal(await nav.locator("[aria-current=page]").count(), 1);
    if (!phone) {
      const left = await nav.boundingBox(),
        right = await main.boundingBox();
      assert.ok(left.x + left.width <= right.x);
    }
    assert.equal(await nav.locator("a").count(), 8);
    assert.equal(await nav.locator('[data-view="schedule"]').count(), 1);
    assert.equal(await nav.locator('[data-view="bookings"]').count(), 1);
    assert.equal(await nav.getByRole("link", { name: "SNS 공유설정" }).count(), 1);
  }
  async function visit(page, selector) {
    stage = page;
    await showMenu();
    await tap(nav.locator('[data-view="' + page + '"]'));
    if (phone) await drawer.waitFor({ state: "detached" });
    await main.locator(selector).waitFor();
    await layout();
    assert.equal(await p.locator(".manager-rail [aria-current=page]").getAttribute("data-view"), page);
  }
  try {
    const site = await begin(p, { kind: "example", slug: "chef" }, user);
    if (width === 320 || width === 1024) {
      await go(p, "menu");
      await field(p, "name", "아주 긴 홈페이지 이름을 한 줄에 다 쓰기 어려운 공방");
      await saved(p, site.ownerId, "menu");
    }
    stage = "signed in home";
    await p.goto("/");
    const header = p.locator(".modu-header");
    const mySite = header.getByRole("link", { name: "내 사이트", exact: true });
    await mySite.waitFor();
    assert.equal(await header.locator(".modu-account a").count(), 1);
    assert.equal(await header.locator('a[href^="/dashboard"]').count(), 1);
    assert.equal(await mySite.getAttribute("href"), "/dashboard");
    if (width <= 890) {
      await tap(header.getByRole("button", { name: "메뉴 열기" }));
      await header.locator(".modu-nav.open").waitFor();
      assert.equal(await header.getByText(/문의함|일정 관리/).count(), 0);
      await tap(header.getByRole("button", { name: "메뉴 닫기" }));
    }
    assert.ok(await header.evaluate((el) => el.scrollWidth <= innerWidth + 1));
    if ([320, 390, 1440].includes(width)) await capture(p, "home-header-" + width);
    await tap(mySite);
    await p.waitForURL("**/dashboard");
    stage = "saved draft";
    await main.locator('.home-status[data-visibility="draft"]').waitFor();
    await main.locator(".home-cover [data-part=hero]").waitFor();
    await main.locator(".home-publish").filter({ hasText: /무료/ }).waitFor();
    await p
      .locator(".home-cover img")
      .first()
      .evaluate((i) => i.decode());
    const remove = main.getByRole("button", { name: "삭제하기", exact: true });
    assert.equal(await remove.count(), 1);
    assert.ok(await remove.isVisible());
    const deleteRequests = [];
    p.on("request", (req) => {
      if (req.url() === base + "/api/site/delete") deleteRequests.push(req.method());
    });
    await tap(remove);
    const confirmation = p.locator(".home-delete-dialog");
    await confirmation.waitFor();
    assert.equal(
      await confirmation.locator("strong").innerText(),
      await main.locator(".home-content h2").innerText(),
    );
    await confirmation.getByText(/구독은 유지/).waitFor();
    await layout(width === 320 || width === 1440);
    if ([320, 390, 1440].includes(width)) await shoot("delete");
    await tap(confirmation.getByRole("button", { name: "취소" }));
    await confirmation.waitFor({ state: "hidden" });
    assert.deepEqual(deleteRequests, []);
    assert.equal(await main.locator(".visit-stats,.site-qr,.dashboard-help,.welcome-steps").count(), 0);
    await layout(width === 320 || width === 1440);
    await shoot("draft");
    const edit = main.getByRole("link", { name: "홈페이지 편집", exact: true });
    const bounds = await edit.boundingBox();
    assert.ok(bounds.y + bounds.height < size[1], "edit link above fold");
    stage = "return to editor";
    await tap(edit);
    await step(p, width === 320 || width === 1024 ? "menu" : "hero");
    await go(p, "review");
    await review(p);
    const { live, site: published } = await publish(p, site.ownerId);
    stage = "published";
    await p.goto("/dashboard");
    await main.locator('.home-status[data-visibility="published"]').waitFor();
    await main
      .locator(".home-cover img")
      .first()
      .evaluate((i) => i.decode());
    assert.ok((await main.locator(".home-url a").getAttribute("href")).includes(live.slug));
    await layout(width === 390 || width === 1440);
    await shoot("published");
    await tap(remove);
    await confirmation.getByText(/공개 중인 홈페이지도 즉시/).waitFor();
    assert.ok((await confirmation.locator(".home-delete-details span").innerText()).includes(live.slug));
    await p.keyboard.press("Escape");
    await confirmation.waitFor({ state: "hidden" });
    assert.deepEqual(deleteRequests, []);
    stage = "share dialog";
    await tap(button("공유하기"));
    await p.locator(".home-share .site-qr img").waitFor();
    await p.locator(".home-share .share-actions").waitFor();
    await layout(width === 390);
    if (width === 390 || width === 1440) await shoot("share");
    await tap(p.locator(".home-share .dialog-close"));
    if (phone) {
      await showMenu();
      await layout(width === 390);
      await shoot("menu");
      await p.keyboard.press("Escape");
      await drawer.waitFor({ state: "detached" });
    }
    await visit("stats", ".visit-enable");
    if (width === 390 || width === 1440) {
      await tap(main.locator(".visit-enable"));
      await main.locator(".visit-stats dl").waitFor();
      await layout();
      await tap(main.locator(".visit-enable"));
      await main.locator('.visit-enable[aria-pressed="false"]').waitFor();
    }
    await visit("schedule", ".plan-header");
    await visit("bookings", ".plan-header");
    await visit("inquiries", ".inbox-heading");
    await visit("subscription", ".mp-card");
    await visit("settings", ".home-delete");
    await shoot("settings");
    await layout(width === 390 || width === 1440);
    await tap(button("주소 변경"));
    await p.locator(".address-dialog").waitFor();
    await p.keyboard.press("Escape");
    await tap(button("비공개로 전환"));
    await tap(button("취소"));
    await tap(button("삭제하기"));
    await p
      .getByRole("dialog")
      .filter({ hasText: /삭제할까요/ })
      .waitFor();
    await tap(button("취소"));
    await visit("home", ".home-site");
    stage = "preservation";
    const latest = (await db.doc("sites/" + site.ownerId).get()).data();
    assert.deepEqual(latest.draft, published.draft);
    assert.deepEqual(latest.published, published.published);
    assert.equal(latest.status, "published");
    assert.deepEqual(deleteRequests, []);
    assert.deepEqual(errors, []);
    console.log(
      "PASS dashboard",
      width,
      "draft, return, publish, navigation, share, settings, data preserved",
    );
  } catch (e) {
    console.error(
      "FAIL dashboard",
      width,
      stage,
      e.message.slice(0, 375),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-4),
      errors,
    );
    await shoot("fail").catch(() => {});
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}

async function empty() {
  const user = identity(),
    ctx = await contextAt([390, 844]),
    p = await ctx.newPage();
  try {
    await p.goto("/login?next=" + encodeURIComponent("/dashboard"));
    await authenticate(p, user);
    await p.waitForURL("**/dashboard");
    const make = p.getByRole("link", { name: "홈페이지 만들기", exact: true });
    await make.waitFor();
    assert.equal(await p.locator(".home-delete,.site-qr,.visit-stats").count(), 0);
    await capture(p, "dashboard-empty-390");
    for (const [tab, add] of [
      ["schedule", "일정 추가"],
      ["bookings", "예약 일정 추가"],
    ]) {
      await p.getByRole("button", { name: "관리 메뉴 열기" }).tap();
      await p.locator('.manager-drawer [data-view="' + tab + '"]').tap();
      await p.locator(".manager-drawer").waitFor({ state: "detached" });
      await p.locator(".plan-info").getByText(/홈페이지에 달력을 추가/).waitFor();
      assert.ok(await p.getByRole("button", { name: add, exact: true }).isDisabled());
      assert.equal(await make.getAttribute("href"), "/dashboard/editor");
    }
    await p.goto(base + "/dashboard");
    await make.tap();
    await p.waitForURL("**/dashboard/editor**");
    console.log("PASS dashboard new user");
  } catch (e) {
    console.error("FAIL new user", e.message.slice(0, 195));
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}

const choice = process.argv.slice(2).map(Number);
try {
  if (!choice.length || choice.includes(0)) await empty();
  for (const size of sizes) if (!choice.length || choice.includes(size[0])) await check(size);
} finally {
  await closeQA();
}
