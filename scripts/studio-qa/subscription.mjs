// Demo Firebase and loopback Next only. Never run against a real tenant.
import assert from "node:assert/strict";
import { browser, base, errors, pageFor } from "./session.mjs";
import { start, publish } from "./actions.mjs";
import { mkdir } from "node:fs/promises";

const dir = ".local/modu-qa/subscriptions";
const id = "plan-" + Date.now().toString(36);
try {
  assert.equal(process.env.MODU_UX_QA, "1");
  assert.equal(new URL(base).hostname, "127.0.0.1");
  await mkdir(dir, { recursive: true });
  const page = await pageFor(390, 844);
  try {
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await page.screenshot({ path: dir + "/" + name + ".jpg", quality: 88, animations: "disabled" });
    };
    await start(page, id, 0);
    await page.locator(".studio-share").click();
    const hint = page.locator(".share-form .share-cache-hint");
    await hint.waitFor();
    assert.match(await hint.innerText(), /카카오톡과 SNS.*저장/);
    await shot("sharing-hint");
    await page.locator("#share-title").fill("달빛 공방의 새 미리보기");
    await page.locator(".share-cancel-pick").click();
    await page.locator(".studio-publish").click();
    await page.locator(".mp-publish input").waitFor();
    assert(await page.locator(".publish-dialog button.full-width").isDisabled());
    await page.locator(".mp-publish input").scrollIntoViewIfNeeded();
    await shot("trial-terms");
    await page.keyboard.press("Escape");
    await page.locator(".publish-dialog").waitFor({ state: "detached" });
    await publish(page, id, undefined, async (dialog) => {
      await dialog.locator(".share-cache-hint").waitFor();
      await shot("sharing-result");
    });
    const opened = await page.request.get(base + "/" + id);
    assert.equal(opened.status(), 200);
    assert((await opened.text()).includes('property="og:title" content="달빛 공방의 새 미리보기"'));
    await page.locator(".studio-share").click();
    await hint.waitFor();
    await page.locator("#share-title").fill("공방 새소식");
    await page.locator(".share-cancel-pick").click();
    await publish(page, id, undefined, async (dialog) => {
      await dialog.locator(".share-cache-hint").waitFor();
      await shot("sharing-updated");
    });
    const updated = await page.request.get(base + "/" + id);
    assert((await updated.text()).includes('property="og:title" content="공방 새소식"'));
    await page.goto("/dashboard/subscription");
    await page.getByRole("heading", { name: "첫 달 무료" }).waitFor();
    assert.doesNotMatch(await page.locator("main").innerText(), /회원 UID/);
    await shot("trial");
    await page.getByRole("button", { name: "구독 해지", exact: true }).click();
    await page.getByRole("button", { name: "즉시 해지하고 비공개" }).click();
    await page.locator('[role="status"]').filter({ hasText: "종료" }).waitFor();
    assert.equal((await page.request.get(base + "/" + id)).status(), 404);
    await page.goto("/dashboard/editor?step=5");
    await page.locator(".mp-publish strong").waitFor();
    assert(await page.locator(".publish-dialog button.full-width").isDisabled());
    await page.goto("/dashboard/admin");
    await page.getByText("관리자로 등록된 계정만 이용할 수 있어요.").waitFor();
    assert.deepEqual(errors, []);
    console.log("Free draft, opt-in, published, instant cancellation, private, trial and admin blocked");
  } catch (error) {
    await page.screenshot({ path: dir + "/trial-failure.jpg" });
    throw error;
  }
} finally {
  await browser.close();
}
