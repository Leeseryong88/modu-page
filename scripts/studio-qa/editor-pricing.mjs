// Check the actual catalog and member API without creating payment orders.
import assert from "node:assert/strict";
import { authenticate, auth, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture } from "./editor-actions.mjs";

const day = 86400000;
async function pricing(size) {
  const [width] = size;
  const user = identity();
  const context = await contextAt(size);
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  try {
    await p.goto("/");
    const faq = p.locator("#faq details").filter({ hasText: "홈페이지 제작과 공개 비용" });
    await faq.locator("summary").click();
    assert.match(await faq.locator("p").innerText(), /30일.*무료.*9,900원/);
    for (const path of ["/service/pricing", "/terms"]) {
      await p.goto(path);
      const text = await p.locator("main").innerText();
      assert.match(text, /9,900원/);
      assert.doesNotMatch(text, /19,800원/);
      await assertLayout(p, path);
      if (path === "/service/pricing") {
        assert.equal(await p.locator(".mp-offer del").innerText(), "9,900원");
        assert.equal(await p.locator(".mp-offer b").innerText(), "0원");
        assert.equal(await p.locator(".mp-offer strong").innerText(), "첫 1개월 무료");
        assert.match(await p.locator(".mp-offer").innerText(), /월 9,900원.*부가세 포함/);
        const offer = p.locator(".mp-trial-price");
        await offer.evaluate(async (row) => {
          await Promise.all(row.getAnimations({ subtree: true }).map((motion) => motion.finished));
        });
        assert.ok(await offer.evaluate((row) => row.scrollWidth <= row.clientWidth + 1));
        await capture(p, "pricing-" + width);
      }
    }
    await p.goto("/login?next=%2Fdashboard%2Fsubscription");
    await authenticate(p, user);
    await p.locator(".mp-manage .mp-card h2").first().waitFor();
    const account = await auth.getUserByEmail(user.email);
    const subscription = db.doc("subscriptions/" + account.uid);
    const now = Date.now();
    for (const legacy of [true, false]) {
      await subscription.set({
        version: legacy ? 1 : 2,
        plan: "paid",
        renew: true,
        paymentId: "local-" + crypto.randomUUID(),
        trialAt: now - 31 * day,
        start: now - day,
        end: now + 29 * day,
        ...(legacy ? {} : { paidAmount: 9900 }),
      });
      await p.reload();
      const card = p.locator(".mp-manage .mp-card").first();
      await card.getByText(/해당 회차 결제액/).waitFor();
      const detail = await card.innerText();
      assert.match(detail, /다음 결제 예정 금액은 9,900원/);
      assert.match(detail, /매월 9,900원/);
      assert.ok(detail.includes("해당 회차 결제액 · " + (legacy ? "19,800원" : "9,900원")));
      if (!legacy) assert.doesNotMatch(detail, /19,800원/);
      await assertLayout(p, "paid " + legacy);
      if (legacy) await capture(p, "pricing-renewal-" + width);
      await card.getByRole("button", { name: "환불 신청", exact: true }).click();
      const estimate = await card.getByText(/예상 환불액/).innerText();
      assert.ok(estimate.includes("예상 환불액 " + (legacy ? "19,800원" : "9,900원")));
      await assertLayout(p, "refund estimate " + legacy);
    }
    assert.deepEqual(errors, []);
    console.log("PASS pricing", width, "FAQ, plan, terms, previous payment, renewal and new payment");
  } finally {
    await context.close();
    await cleanup(user);
  }
}

try {
  for (const size of [
    [320, 640],
    [1440, 900],
  ])
    await pricing(size);
} finally {
  await closeQA();
}
