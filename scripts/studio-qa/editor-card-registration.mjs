// Local accounts only. The SDK, authentication window and checkout responses
// below are fakes. All other off-origin requests are blocked by contextAt.
import assert from "node:assert/strict";
import { authenticate, base, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { capture } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

const route = "/dashboard/subscription";
const day = 86400000;

async function verify(variant, size) {
  const [width] = size;
  const user = identity(),
    ctx = await contextAt(size),
    p = await ctx.newPage();
  const tap = (locator) => (width <= 768 ? locator.tap() : locator.click());
  const test = variant.startsWith("test");
  const expired = variant === "expired";
  const scheduled = variant === "trial";
  const existing = variant === "existing";
  const cancel = variant.includes("cancel") || variant === "back";
  const inPlace = variant === "sdk-cancel" || variant === "back";
  const closed = variant === "close";
  const now = Date.now();
  const trialAt = scheduled ? now - 10 * day : now - 50 * day;
  const month = new Date(trialAt + 9 * 3600000);
  const date = month.getUTCDate();
  month.setUTCMonth(month.getUTCMonth() + 2, 0);
  month.setUTCDate(Math.min(date, month.getUTCDate()));
  const until = month.getTime() - 9 * 3600000;
  const summary = {
    checkout: test,
    liveBilling: !test,
    canStart: !expired && !scheduled,
    version: 5,
    state: expired ? "expired" : scheduled ? "trial" : "free",
    live: false,
    renew: false,
    ...(expired || scheduled ? { plan: "trial", trialAt, start: trialAt, end: until } : {}),
  };
  const view = {
    registered: existing,
    now,
    version: 8,
    failed: false,
    pending: false,
    orderId: null,
    stage: "empty",
  };
  const commands = [],
    errors = [],
    destinations = [];
  const main = p.locator(".mp-manage");
  const dialog = p.locator(".checkout-dialog");
  const charge = dialog.locator(".checkout-pay");
  const checkbox = dialog.getByRole("checkbox");
  const trigger = main.locator("[data-payment] button.mp-primary");
  let sdkLoads = 0;
  let stage = "login";
  async function shoot(name) {
    await p.locator(".manager-account span").evaluateAll((els) =>
      els.forEach((el) => {
        el.textContent = "demo@example.test";
        el.removeAttribute("title");
      }),
    );
    await capture(p, name);
  }
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("framenavigated", (frame) => {
    if (frame === p.mainFrame()) destinations.push(new URL(frame.url()).pathname);
  });
  try {
    await p.route("https://js.tosspayments.com/v2/standard", (r) => {
      sdkLoads++;
      if (variant === "retry" && sdkLoads === 1) return r.abort();
      // Body must be clickable, but the original navigation must be inert.
      return r.fulfill({
        contentType: "application/javascript",
        body: `window.TossPayments=()=>({payment:()=>({requestBillingAuth:async (args)=>{
          if(args.windowTarget==="self" || args.method!=="CARD" || args.successUrl!==args.failUrl ||
              new URL(args.successUrl).origin!==location.origin ||
              new URL(args.successUrl).search!=="?manage=1" || document.body.style.pointerEvents==="none" ||
              !document.querySelector(".manager-frame").inert || document.querySelector(".checkout-dialog")) throw Error("overlay");
          const finish=document.createElement("button");
          finish.textContent="인증 응답 보내기";
          finish.id="fake-auth";
          finish.style.cssText="position:fixed;top:24px;left:24px;z-index:300000;background:white;padding:15px";
          document.body.append(finish);
          await new Promise(resolve=>finish.onclick=resolve);
          finish.remove();
          ${
            variant === "back"
              ? 'window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted:true}));await new Promise(()=>{});'
              : variant === "sdk-cancel"
                ? 'throw {code:"USER_CANCEL"};'
                : "location.assign(args.successUrl" +
                  (cancel ? "" : '+"&authKey=mock&customerKey="+crypto.randomUUID()') +
                  ");await new Promise(()=>{});"
          }
        }})})`,
      });
    });
    await p.route(base + "/api/subscription", (r) => r.fulfill({ json: summary }));
    await p.route(base + "/api/subscription/checkout", (r) => {
      const cmd = r.request().postDataJSON();
      commands.push(cmd);
      if (cmd.action === "start") {
        view.version++;
        return r.fulfill({
          json: { clientKey: test ? "test_ck_mock" : "live_ck_mock", customerKey: crypto.randomUUID() },
        });
      }
      if (cmd.action === "finish" || cmd.action === "subscribe") {
        view.registered = true;
        view.stage = "ready";
        if (!test)
          Object.assign(summary, {
            renew: true,
            canStart: false,
            state: "trial",
            plan: "trial",
            version: 6,
            start: now,
            end: now + 30 * day,
          });
        if (variant === "lost") return r.abort();
      }
      return r.fulfill({ json: view });
    });
    await p.goto("/login?next=" + encodeURIComponent(route));
    await authenticate(p, user);
    await trigger.waitFor();
    assert.equal(new URL(p.url()).pathname, route);
    assert.equal(sdkLoads, 0);
    destinations.length = 0;
    stage = "open";
    await tap(trigger);
    await dialog.waitFor();
    if (variant === "retry") {
      await dialog
        .getByRole("alert")
        .filter({ hasText: /카드 등록창/ })
        .waitFor();
      assert.equal(commands.filter((c) => c.action === "start").length, 0);
      await tap(dialog.locator(".checkout-recheck"));
    }
    await checkbox.waitFor();
    await charge.filter({ hasNotText: /준비 중/ }).waitFor();
    assert.ok(await charge.isDisabled());
    assert.equal(await checkbox.isChecked(), false);
    assert.equal(await dialog.locator(".checkout-order strong").innerText(), expired ? "19,800원" : "0원");
    assert.equal(await dialog.locator("input:not([type=checkbox])").count(), 0);
    assert.equal(new URL(p.url()).pathname, route);
    assert.deepEqual(destinations, []);
    if (scheduled) assert.ok((await dialog.innerText()).includes("무료 이용이 끝나는 날"));
    if (test) assert.ok((await dialog.innerText()).includes("테스트 카드만"));
    stage = "layout";
    const bounds = await dialog.boundingBox();
    assert.ok(
      bounds.x >= 0 &&
        bounds.x + bounds.width <= width + 1 &&
        bounds.y >= -1 &&
        bounds.y + bounds.height <= size[1] + 1,
    );
    assert.ok(
      await dialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          el.querySelector(".checkout-body").scrollWidth <=
            el.querySelector(".checkout-body").clientWidth + 1,
      ),
    );
    if (["first", "expired", "test"].includes(variant)) {
      assert.deepEqual(await accessibilityIssues(p), []);
      await shoot("registration-" + variant + "-" + width);
    }
    if (closed) {
      await tap(dialog.locator(".dialog-close"));
      await dialog.waitFor({ state: "detached" });
      assert.ok(commands.every((c) => c.action === "status"));
      await p.waitForFunction(() => document.activeElement.matches("[data-payment] .mp-primary"));
      await tap(trigger);
      await checkbox.waitFor();
      await p.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      assert.deepEqual(destinations, []);
      return;
    }
    stage = "authorize";
    await tap(checkbox);
    await tap(charge);
    if (!existing) {
      await p.locator("#fake-auth").waitFor();
      assert.equal(new URL(p.url()).pathname, route);
      assert.deepEqual(destinations, []);
      await tap(p.locator("#fake-auth"));
    }
    stage = "return";
    if (cancel) {
      await dialog.getByText(variant === "back" ? /카드 인증을 마쳤다면/ : /등록을 취소/).waitFor();
      if (inPlace) await tap(dialog.locator(".checkout-recheck"));
      await checkbox.waitFor();
      assert.equal(await checkbox.isChecked(), false);
      await tap(dialog.getByRole("button", { name: "구독 관리로" }));
      await dialog.waitFor({ state: "detached" });
      await trigger.waitFor();
    } else {
      if (variant === "lost") await tap(dialog.locator(".checkout-recheck"));
      await main
        .locator(".mp-info[role=status]")
        .filter({ hasText: test ? /테스트 카드를 등록/ : /정기구독을 확인/ })
        .waitFor();
      await main
        .locator("[data-payment]")
        .getByText(/카드 등록 완료/)
        .waitFor();
      assert.equal(await dialog.count(), 0);
    }
    assert.equal(new URL(p.url()).pathname, route);
    assert.equal(new URL(p.url()).search, "");
    assert.ok(destinations.every((path) => path === route || path === "/api/subscription/checkout/return"));
    const changes = commands.filter((c) => c.action !== "status");
    assert.deepEqual(
      changes.map((c) => c.action),
      existing ? ["subscribe"] : cancel ? ["start"] : ["start", "finish"],
    );
    const cmd = changes[0];
    assert.equal(cmd.version, 8);
    if (!test) {
      assert.equal(cmd.mode, "live");
      assert.equal(cmd.subVersion, 5);
      assert.equal(cmd.monthlyKRW, 19800);
      assert.equal(cmd.recurring, true);
      if (scheduled) assert.equal(cmd.firstChargeAt, until);
      else if (expired) assert.equal(cmd.firstChargeAt, null);
      else assert.match(cmd.firstChargeAt, /^\d{4}-\d{2}-\d{2}$/);
    } else assert.deepEqual(cmd, { action: "start", version: 8 });
    assert.equal(sdkLoads, existing ? 0 : (cancel && !inPlace) || variant === "retry" ? 2 : 1);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      "FAIL registration",
      variant,
      width,
      stage,
      e.message.slice(0, 274),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
      commands.map((c) => c.action),
      errors,
    );
    await shoot("registration-fail-" + variant).catch(() => {});
    process.exitCode = 1;
    return false;
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}
try {
  for (const [variant, size] of [
    ["first", [1440, 900]],
    ["phone", [390, 844]],
    ["close", [375, 812]],
    ["cancel", [430, 932]],
    ["sdk-cancel", [1024, 768]],
    ["back", [375, 812]],
    ["existing", [1920, 1080]],
    ["expired", [320, 640]],
    ["trial", [768, 1024]],
    ["test", [375, 812]],
    ["test-cancel", [390, 844]],
    ["retry", [1440, 900]],
    ["lost", [390, 844]],
  ]) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(variant)) continue;
    if ((await verify(variant, size)) !== false) console.log("PASS registration", variant, size[0]);
  }
} finally {
  await closeQA();
}
