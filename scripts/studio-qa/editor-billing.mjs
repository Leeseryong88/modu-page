// Uses only the local app and demo emulator. Intercept billing transport,
// never load any payment SDK or issue a provider request.
import assert from "node:assert/strict";
import { accessibilityIssues } from "./editor-axe.mjs";
import { begin, base, catalog, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture, exampleDetails, field, go, review, saved, step } from "./editor-actions.mjs";

async function verify(variant, size) {
  const ctx = await contextAt(size);
  const user = identity();
  const p = await ctx.newPage();
  const errors = [],
    commands = [];
  const registering = [
    "card",
    "card-cancel",
    "card-desktop",
    "sdk-cancel",
    "card-session",
    "card-recovery",
  ].includes(variant);
  const fresh = variant === "first" || variant === "cancel" || registering;
  const callback = [];
  const destinations = [];
  p.on("framenavigated", (f) => {
    if (f === p.mainFrame()) destinations.push(new URL(f.url()).pathname);
  });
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
    // Keep billing mocks on the same router as the context's network guard.
    // Removing a separate page router while a publication request is finishing
    // can run Playwright's fallback twice. Each variant owns its own context.
    await ctx.route(base + "/api/subscription", async (r) => {
      try {
        const reply = await r.fetch();
        assert.ok(reply.ok());
        const data = await reply.json();
        await r.fulfill({
          json: { ...data, liveBilling: variant !== "unavailable", sandboxTrial: false, checkout: false },
        });
      } catch (error) {
        errors.push(error.name);
        await r.abort().catch(() => {});
      }
    });
    const view = { registered: !registering, version: 5, now, failed: false, pending: false, orderId: null };
    // Fulfil with a local fake before the general off-origin blocker.
    // The fictitious provider navigates only to the local callback.
    if (registering) {
      await ctx.route("https://js.tosspayments.com/v2/standard", (r) =>
        r.fulfill({
          contentType: "application/javascript",
          body:
            "window.TossPayments=()=>({payment:()=>({requestBillingAuth:async args=>{if (args.successUrl!==args.failUrl||args.method!=='CARD'||new URL(args.successUrl).origin!==location.origin||args.windowTarget==='self'||document.body.style.pointerEvents==='none'||document.querySelector('.checkout-dialog')) throw Error('unexpected callback');" +
            (variant === "sdk-cancel" ? "throw {code:'USER_CANCEL'};" : "location.assign(args.successUrl);") +
            "}})})",
        }),
      );
      await ctx.route(base + "/api/subscription/checkout/return?*", (r) => {
        const u = new URL(r.request().url());
        callback.push(u.search);
        const result = variant === "card-cancel" ? "cancel" : "finish";
        return r.fulfill({
          status: 303,
          headers: {
            location:
              base +
              "/dashboard/editor?step=5&returned=" +
              u.searchParams.get("publish") +
              "&payment=live&result=" +
              result,
          },
        });
      });
    }
    await ctx.route(base + "/api/subscription/checkout", async (r) => {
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
        if (variant === "lost") return r.abort("failed");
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
    await exampleDetails(p);
    await p.getByRole("button", { name: "후기 영역 삭제하기" }).click();
    if (variant !== "restricted") await review(p);
    if (variant === "first") {
      assert.equal(await p.getByRole("button", { name: /방문자 화면으로 확인|이전 버전 보기/ }).count(), 0);
      assert.ok(await p.locator("#publish-site .content-check input").isChecked());
      await p.locator(".publication-dialog > .dialog-close").click();
      await step(p, "menu");
      await p.locator(".studio-publish").click();
      await step(p, "review");
      assert.ok(await p.locator("#publish-site .content-check input").isChecked());
    }
    await saved(p, uid, "review");
    assert.equal(await p.locator(".publication-dialog input[type=checkbox]").count(), 1, "one content check");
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
    const card = p.locator(".checkout-dialog");
    await card.waitFor();
    assert.equal(new URL(p.url()).pathname, "/dashboard/editor");
    assert.equal(await p.locator(".publication-dialog").count(), 0);
    const staged = (await db.doc("sites/" + uid).get()).data();
    assert.equal(staged.published, null);
    assert.ok(staged.draftSlug);
    assert.equal(staged.draft.name, "올바른 자세를 배우는 곳");
    assert.deepEqual(staged.draft.reviews, first.draft.reviews);
    assert.ok(staged.draft.navigation.pendingRemoval.includes("reviews"));
    assert.equal(published, 0);

    if (variant === "unavailable") {
      await card.getByText(/지금은 결제를 이용할 수 없어요/).waitFor();
      assert.equal(await card.locator(".checkout-pay").count(), 0);
      assert.equal(commands.length, 0);
      await p.keyboard.press("Escape");
      await step(p, "review");
      return;
    }
    const consent = card.locator("input[type=checkbox]");
    await consent.waitFor();
    const charge = card.locator("button.checkout-pay");
    assert.ok(await charge.isDisabled());
    assert.ok((await card.innerText()).includes("9,900원"));
    assert.equal(await card.locator(".checkout-order strong").innerText(), fresh ? "0원" : "9,900원");
    assert.equal((await card.locator(".checkout-order dd").first().innerText()) === "오늘", !fresh);
    await assertLayout(p, "payment " + variant);
    await capture(p, "checkout-" + variant);
    if (["cancel", "expired", "card"].includes(variant))
      assert.deepEqual(await accessibilityIssues(p), [], "checkout accessibility");
    assert.deepEqual(
      commands.map((c) => c.action),
      ["status"],
    );
    if (variant === "cancel") {
      await card.getByRole("button", { name: "최종 확인으로" }).click();
      await step(p, "review");
      assert.ok(await p.locator(".content-check input").isChecked());
      assert.equal(await p.locator("#field-slug").inputValue(), staged.draftSlug);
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
    if (variant === "card-session" || variant === "card-recovery") {
      await p.addInitScript(
        ({ ownerId, revision, draft, guide, draftSlug, clear }) => {
          if (!new URLSearchParams(location.search).has("payment")) return;
          if (clear) sessionStorage.removeItem("modu:review-before-checkout:" + ownerId);
          else
            sessionStorage.setItem(
              "modu:editor:" + ownerId,
              JSON.stringify({
                owner: ownerId,
                changedAt: Date.now(),
                revision,
                content: { ...draft, tagline: "이 기기에 남아 있는 소개" },
                slug: draftSlug,
                guide: { ...guide, current: "hero" },
              }),
            );
        },
        {
          ownerId: uid,
          revision: staged.revision,
          draft: staged.draft,
          guide: staged.guide,
          draftSlug: staged.draftSlug,
          clear: variant === "card-session",
        },
      );
    }
    if (variant === "stale") await db.doc("sites/" + uid).update({ revision: staged.revision + 1 });
    await consent.check();
    await charge.click();
    if (variant === "card-session" || variant === "card-recovery") {
      if (variant === "card-session") {
        await p
          .locator(".publication-dialog")
          .getByText(/다시 결제하기 전에 구독 관리/)
          .waitFor();
        assert.equal(await p.locator(".content-check input").isChecked(), false);
      } else {
        await p.locator(".recovery-dialog").getByText("이어서 편집하기").click();
        await step(p, "hero");
        await go(p, "menu");
        await field(p, "name", "등록 뒤 계속 작성한 이름");
        const kept = await saved(p, uid, "menu");
        assert.equal(kept.draft.name, "등록 뒤 계속 작성한 이름");
        assert.equal(kept.draft.tagline, "이 기기에 남아 있는 소개");
      }
      assert.equal(published, 0);
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status", "start"],
      );
      return;
    }
    if (variant === "stale") {
      await card.getByText(/저장한 초안이나 주소가 바뀌었어요/).waitFor();
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status"],
      );
      assert.equal(published, 0);
      return;
    }
    if (variant === "lost") {
      await card.locator(".checkout-recheck").click();
      assert.equal(published, 0);
    }
    if (variant === "sdk-cancel") {
      await card.getByText(/결제카드 등록을 취소/).waitFor();
      assert.equal(published, 0);
      await card.locator(".checkout-recheck").click();
      await consent.waitFor();
      assert.equal(await consent.isChecked(), false);
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status", "start", "status"],
      );
      return;
    }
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
      await consent.waitFor();
      assert.equal(await consent.isChecked(), false);
      assert.equal(published, 0);
      assert.deepEqual(callback, ["?editor=1&publish=" + staged.revision]);
      assert.deepEqual(
        commands.map((c) => c.action),
        ["status", "start", "status"],
      );
      return;
    }
    await p.locator(".publication-dialog .publisher-confirmed").waitFor();
    assert.equal(new URL(p.url()).pathname, "/dashboard/editor");
    assert.equal(new URL(p.url()).searchParams.has("result"), false);
    assert.equal(await card.count(), 0);
    await step(p, "review");
    assert.equal(published, 0);
    if (registering) assert.deepEqual(callback, ["?editor=1&publish=" + staged.revision]);
    assert.deepEqual(
      commands.map((c) => c.action),
      registering
        ? ["status", "start", "finish"]
        : variant === "declined"
          ? ["status", "subscribe", "status", "subscribe"]
          : ["status", "subscribe"],
    );
    assert.equal(commands[1].recurring, true);
    assert.equal(commands[1].monthlyKRW, 9900);
    assert.equal(commands[1].accept, catalog.POLICY);
    if (fresh) assert.match(commands[1].firstChargeAt, /^\d{4}-\d\d-\d\d$/);
    else assert.equal(commands[1].firstChargeAt, null);
    await action.filter({ hasText: "공개하기" }).waitFor();
    assert.equal(await action.innerText(), "현재 상태로 공개하기");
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
    try {
      await p.close();
      await ctx.unrouteAll({ behavior: "wait" });
    } finally {
      try {
        await ctx.close();
      } finally {
        await cleanup(user);
      }
    }
    assert.deepEqual(errors, []);
    assert.ok(
      !destinations.some((d) => d.startsWith("/dashboard/subscription")),
      "no navigation to subscription management",
    );
  }
}
for (const [scenario, size] of [
  ["first", [375, 812]],
  ["expired", [1440, 900]],
  ["cancel", [320, 640]],
  ["restricted", [1024, 768]],
  ["card", [390, 844]],
  ["card-cancel", [430, 932]],
  ["card-desktop", [1440, 900]],
  ["sdk-cancel", [1024, 768]],
  ["declined", [768, 1024]],
  ["pending", [1920, 1080]],
  ["lost", [375, 812]],
  ["card-session", [375, 812]],
  ["card-recovery", [1440, 900]],
  ["stale", [1440, 900]],
  ["unavailable", [320, 640]],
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
