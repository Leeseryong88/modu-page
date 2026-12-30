// A real choice on the landing page opens the editor in one action. A pasted
// link alone or an account with work in progress still needs a decision.
import assert from "node:assert/strict";
import {
  auth,
  authenticate,
  base,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  db,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, saved, step } from "./editor-actions.mjs";
import { chooseGoogleAccount } from "./session.mjs";

const raw = "/dashboard/editor?example=diver&guided=1&start=example";
const choice = { kind: "example", slug: "diver" };
const args = process.argv.slice(2);

async function check(size, signedIn) {
  const [width] = size;
  const user = identity();
  const ctx = await contextAt(size);
  const p = await ctx.newPage();
  const click = (b) => (width <= 768 ? b.tap() : b.click());
  const starts = [];
  const errors = [];
  let stage = "select";
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (req) => {
    if (req.url() === base + "/api/site/start") starts.push(req.postDataJSON());
  });
  await p.addInitScript(() => {
    const observer = new MutationObserver((records) => {
      if (
        records.some((rec) =>
          Array.from(rec.addedNodes).some(
            (n) =>
              n.nodeType === 1 &&
              (n.matches(".ts-decision,.ts-grid") || n.querySelector(".ts-decision,.ts-grid")),
          ),
        )
      ) {
        window.sawPicker = true;
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  try {
    if (signedIn) {
      stage = "pasted URL";
      await p.goto(raw);
      await authenticate(p, user);
      await p.getByRole("button", { name: "이 예시로 편집하기" }).waitFor();
      assert.equal(starts.length, 0, "a URL is not consent to create");
      assert.ok(await p.evaluate(() => window.sawPicker));
    }
    const select = async () => {
      await p.goto("/");
      await p
        .locator(signedIn || starts.length ? '.modu-account a[href="/dashboard"]' : 'a[href^="/login"]')
        .first()
        .waitFor({ state: "attached" });
      const diver = p.locator(".mp-designs button").filter({ hasText: "프리다이빙" });
      await click(diver);
      await p.locator(".mp-designs [aria-pressed=true]").filter({ hasText: "프리다이빙" }).waitFor();
      const action = p.locator('.mp-caption [data-guide="example"]');
      assert.ok(decodeURIComponent(await action.getAttribute("href")).includes(raw));
      if (width === 1024) await action.press("Enter");
      else await click(action);
    };
    const retry = width === 430;
    if (retry) {
      await p.route("**/api/site/start", (r) => r.fulfill({ status: 503, json: { error: "응답 지연" } }), {
        times: 1,
      });
    }
    stage = "home";
    await select();
    if (!signedIn) {
      stage = "login";
      await p.locator(".google-auth-button:enabled").waitFor();
      assert.equal(starts.length, 0);
      await chooseGoogleAccount(p, user.email.split("@")[0]);
      await p.locator(".mp-consent").waitFor();
      assert.equal(starts.length, 0, "a draft cannot precede consent");
      for (const consent of await p.locator(".mp-consent input").all()) await consent.check();
      await click(p.locator(".mp-consent .mp-primary"));
    }
    if (retry) {
      stage = "retry";
      await p.locator(".ts-opening [role=alert]").waitFor();
      assert.equal(starts.length, 1);
      await click(p.getByRole("button", { name: "다시 시도", exact: true }));
    }
    stage = "automatic editor";
    await p.locator('.studio[data-slide="hero"]').waitFor({ timeout: 75000 });
    await step(p, "hero");
    assert.equal(await p.evaluate(() => !!window.sawPicker), false, "brief duplicate picker");
    assert.equal(p.url(), base + "/dashboard/editor");
    assert.equal(starts.length, retry ? 2 : 1);
    for (const request of starts)
      assert.deepEqual(request, { template: choice, revision: 0, replaceDraft: false });
    const { uid } = await auth.getUserByEmail(user.email);
    const created = await saved(p, uid, "hero");
    assert.equal(created.revision, 1);
    assert.equal(created.status, "draft");
    await compareSource(created, choice);
    await assertLayout(p, "direct " + width);
    if ([390, 1440].includes(width)) await capture(p, "direct-diver-" + width);
    stage = "reload";
    await p.reload();
    await step(p, "hero");
    assert.deepEqual((await saved(p, uid)).draft, created.draft);
    stage = "preserve on repeated choice";
    await select();
    const keep = p.getByRole("button", { name: "기존 초안 유지", exact: true });
    await keep.waitFor();
    assert.equal(starts.length, retry ? 2 : 1);
    await click(keep);
    await step(p, "hero");
    assert.deepEqual((await db.doc("sites/" + uid).get()).data(), created);
    assert.deepEqual(errors, []);
    console.log(
      "PASS direct diver",
      width,
      signedIn ? "member" : "Google + consent",
      retry ? "retry" : "one request",
      "reload, preserve",
    );
  } catch (error) {
    process.exitCode = 1;
    console.error(
      "FAIL direct diver",
      width,
      stage,
      error.message.slice(0, 180),
      error.stack.split("\n").find((l) => l.includes("editor-direct")),
      starts.length,
      errors,
    );
  } finally {
    await ctx.close();
    await cleanup(user);
  }
}

try {
  for (const [i, size] of sizes.entries()) {
    if (!args.length || args.includes(String(size[0]))) await check(size, i % 2 === 1);
  }
} finally {
  await closeQA();
}
