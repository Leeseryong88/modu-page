// Uses only the local app and demo emulator. Intercept billing transport,
// never load any payment SDK or issue a provider request.
import assert from "node:assert/strict";
import { begin, base, catalog, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, review, saved, step } from "./editor-actions.mjs";

async function verify(variant, size) {
  const ctx = await contextAt(size);
  const user = identity();
  const p = await ctx.newPage();
  const errors = [],
    commands = [];
  const registering = variant === "card" || variant === "card-cancel";
  const fresh = variant === "first" || variant === "cancel" || registering;
  const callback = [];
  let published = 0;
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/publish") published++;
  });
  try {
    const first = await begin(p, { kind: "example", slug: "trainer" }, user);
    const uid = first.ownerId,
      now = Date.now();
    const sub = db.doc("subscriptions/" + uid);
    if (!fresh) {
      await sub.set(
        variant === "restricted"
          ? { suspended: true, version: 1 }
          : {
              plan: "trial",
              start: now - 40 * 86400000,
              end: now - 10 * 86400000,
              trialAt: now - 40 * 86400000,
              version: 1,
              renew: false,
            },
      );
    }
    await p.route(base + "/api/subscription", async (r) => {
      try {
        const reply = await r.fetch();
        assert.ok(reply.ok());
        const data = await reply.json();
        await r.fulfill({ json: { ...data, liveBilling: true, sandboxTrial: false, checkout: false } });
      } catch (error) {
        errors.push(error.name);
        await r.abort().catch(() => {});
      }
    });
    const view = { registered: !registering, version: 5, now, failed: false, pending: false, orderId: null };
    // Fulfil with a local fake before the general off-origin blocker.
    // The fictitious provider navigates only to the local callback.
    if (registering) {
      await p.route("https://js.tosspayments.com/v2/standard", (r) =>
        r.fulfill({
          contentType: "application/javascript",
          body: "window.TossPayments=()=>({payment:()=>({requestBillingAuth:async args=>{if (args.successUrl!==args.failUrl||args.method!=='CARD'||new URL(args.successUrl).origin!==location.origin) throw Error('unexpected callback');location.assign(args.successUrl);}})})",
        }),
      );
      await p.route(base + "/api/subscription/checkout/return?*", (r) => {
        const u = new URL(r.request().url());
        callback.push(u.search);
        const result = variant === "card" ? "finish" : "cancel";
        return r.fulfill({
          status: 303,
          headers: { location: base + "/dashboard/subscription" + u.search + "&result=" + result },
        });
      });
    }
    await p.route(base + "/api/subscription/checkout", async (r) => {
      const req = r.request().postDataJSON();
      commands.push(req);
      if (req.action === "start")
        return r.fulfill({ json: { clientKey: "live_ck_mock", customerKey: crypto.randomUUID() } });
      if (
        req.action === "subscribe" &&
        (variant === "pending" || variant === "declined") &&
        commands.length === 2
      ) {
        view.pending = variant === "pending";
        view.failed = variant === "declined";
        return r.fulfill({ json: view });
      }
      if (req.action === "subscribe" || req.action === "finish") {
        view.registered = true;
        view.failed = false;
        await sub.set({
          plan: fresh ? "trial" : "paid",
          start: now,
          end: now + 30 * 86400000,
          trialAt: fresh ? now : now - 40 * 86400000,
          renew: true,
          version: 2,
        });
      }
      await r.fulfill({ json: view });
    });
    await go(p, "menu");
    await field(p, "name", "올바른 자세를 배우는 곳");
    await go(p, "review");
    const action = p.locator(".gs-bottom .gs-next");
    const label = fresh
      ? "1개월 무료로 공개하기"
      : variant === "restricted"
        ? "공개 제한"
        : "구독하고 공개하기";
    await action.filter({ hasText: label }).waitFor();
    const shortcut = p.locator(".review-shortcut");
    if (variant !== "restricted") {
      await shortcut.click();
      await p.locator(".gs-check[data-mandatory=true] summary:focus").waitFor();
    }
    await p.getByRole("button", { name: "후기 영역 삭제하기" }).click();
    if (variant !== "restricted") {
      await shortcut.click();
      await p.locator("#publish-site .content-check input:focus").waitFor();
    }
    await review(p);
    if (variant === "first") {
      await p.locator(".gs-review-preview").click();
      await p.getByRole("button", { name: "편집으로 돌아가기", exact: true }).click();
      assert.ok(await p.locator("#publish-site .content-check input").isChecked());
      await p.getByRole("button", { name: "도구 접기" }).click();
      await p.getByRole("button", { name: "공개 설정 열기" }).click();
      assert.ok(await p.locator("#publish-site .content-check input").isChecked());
    }
    await saved(p, uid, "review");
    assert.equal(await p.locator(".inline-publish input[type=checkbox]").count(), 1, "one content check");
    await assertLayout(p, "review " + variant);
    await capture(p, "billing-" + variant);
    if (variant === "restricted") {
      assert.ok(await action.isDisabled());
      assert.equal(published, 0);
      assert.equal(commands.length, 0);
      return;
    }
    assert.ok(await action.isEnabled(), label);
    await action.click();
    await p.waitForURL("**/dashboard/subscription?publish=*");
    const staged = (await db.doc("sites/" + uid).get()).data();
    assert.equal(staged.published, null);
    assert.equal(new URL(p.url()).searchParams.get("publish"), String(staged.revision));
    assert.equal(staged.draft.name, "올바른 자세를 배우는 곳");
    assert.deepEqual(staged.draft.reviews, first.draft.reviews);
    assert.ok(staged.draft.navigation.pendingRemoval.includes("reviews"));
    assert.equal(published, 0);
    const card = p.locator(".mp-card").filter({ hasText: "결제수단 및 정기결제" });
    const consent = card.locator("input[type=checkbox]");
    await consent.waitFor();
    const charge = card.locator("button.mp-primary");
    assert.ok(await charge.isDisabled());
    assert.ok((await card.innerText()).includes("19,800원"));
    await assertLayout(p, "payment " + variant);
    assert.deepEqual(
      commands.map((c) => c.action),
      ["status"],
    );
    if (variant === "cancel") {
      await card.getByRole("link", { name: "편집기로 돌아가기" }).click();
      await step(p, "review");
      await p.locator(".removal-summary [data-restore=reviews]").click();
      await go(p, "reviews");
      assert.deepEqual((await saved(p, uid)).draft.reviews, first.draft.reviews);
      assert.equal(published, 0);
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status"],
      );
      return;
    }
    await consent.check();
    await charge.click();
    if (variant === "pending" || variant === "declined") {
      const pending = variant === "pending";
      await card.getByText(pending ? /승인 결과를 확인/ : /최근 결제 또는 갱신에 실패/).waitFor();
      assert.equal(published, 0);
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status", "subscribe", "status"],
      );
      if (pending) {
        assert.equal(await charge.count(), 0);
        return;
      }
      assert.equal(await consent.isChecked(), false);
      await consent.check();
      await charge.click();
    }
    if (variant === "card-cancel") {
      await card.getByText(/결제카드 등록을 취소/).waitFor();
      assert.equal(published, 0);
      assert.deepEqual(callback, ["?publish=" + staged.revision]);
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status", "start", "status"],
      );
      return;
    }
    await p.waitForURL("**/dashboard/editor?step=5&returned=*");
    await step(p, "review");
    assert.equal(published, 0);
    if (registering) assert.deepEqual(callback, ["?publish=" + staged.revision]);
    assert.deepEqual(
      commands.map((c) => c.action),
      registering
        ? ["status", "start", "finish"]
        : variant === "declined"
          ? ["status", "subscribe", "status", "subscribe"]
          : ["status", "subscribe"],
    );
    assert.equal(commands[1].recurring, true);
    assert.equal(commands[1].monthlyKRW, 19800);
    assert.equal(commands[1].accept, catalog.POLICY);
    if (fresh) assert.match(commands[1].firstChargeAt, /^\d{4}-\d\d-\d\d$/);
    else assert.equal(commands[1].firstChargeAt, null);
    await action.filter({ hasText: "공개하기" }).waitFor();
    assert.equal(await action.innerText(), "공개하기");
    assert.equal(
      await p.locator("#publish-site input").count(),
      0,
      "do not ask for content rights twice on the same revision",
    );
    const [result] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site/publish"),
      action.click(),
    ]);
    assert.equal(result.status(), 200);
    const written = await result.json();
    assert.equal(published, 1);
    assert.ok(!written.draft.reviews?.length);
    assert.ok(!written.published.reviews?.length);
    assert.equal(written.draft.navigation.pendingRemoval, undefined);
    assert.equal(written.publicationCheck.policy, catalog.CONTENT_POLICY);
    assert.equal(written.published.name, staged.draft.name);
  } catch (e) {
    await capture(p, "billing-fail-" + variant).catch(() => {});
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    await ctx.close();
    await cleanup(user);
    assert.deepEqual(errors, []);
  }
}
for (const [scenario, size] of [
  ["first", [375, 812]],
  ["expired", [1440, 900]],
  ["cancel", [320, 640]],
  ["restricted", [1024, 768]],
  ["card", [390, 844]],
  ["card-cancel", [430, 932]],
  ["declined", [768, 1024]],
  ["pending", [1920, 1080]],
]) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(scenario)) continue;
  try {
    await verify(scenario, size);
    console.log("PASS subscription", scenario, size[0]);
  } catch (e) {
    console.error(
      "FAIL subscription",
      scenario,
      e.message.slice(0, 205),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
    );
    process.exitCode = 1;
  }
}
await closeQA();
