// Disposable Firebase Auth identities and two independent browser sessions.
// The operator and the member use the actual inbox, not a mocked answer.
import assert from "node:assert/strict";
import {
  auth,
  authenticate,
  base,
  cleanup,
  closeQA,
  contextAt,
  db,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { capture } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

const api = base + "/api/support";
const operatorId = "ops-local-demo-admin";
const subject = "공개한 홈페이지에서 일정을 어떻게 보여주나요?";
const body = "카페에서 주말 커피 수업을 시작해요.\n달력을 추가하는 방법이 궁금합니다.";
const response =
  "홈페이지 편집에서 ‘슬라이드 추가’를 눌러 일정(달력)을 선택해 주세요.\n공개한 뒤 내 사이트의 일정 관리에서 수업을 등록할 수 있어요.";
const button = (root, name) => root.getByRole("button", { name, exact: true });
async function discard(user) {
  const account = await auth.getUserByEmail(user.email).catch((e) => {
    if (e.code !== "auth/user-not-found") throw e;
  });
  if (!account) return;
  assert.match(user.email, /^editor-qa-[0-9a-f-]{36}@example\.test$/);
  const box = db.doc("supportInboxes/" + account.uid);
  const records = await db.collection("supportTickets").where("ownerId", "==", account.uid).get();
  for (const entry of records.docs) {
    assert.equal(entry.get("ownerId"), account.uid);
    await entry.ref.delete();
  }
  await db.recursiveDelete(box);
  assert.equal((await box.collection("tickets").limit(1).get()).empty, true);
  assert.equal(
    (await db.collection("supportTickets").where("ownerId", "==", account.uid).limit(1).get()).empty,
    true,
  );
  await cleanup(user);
}

async function run(size) {
  const [width] = size,
    mobile = width < 1000;
  const user = identity(),
    manager = identity(),
    ownerCtx = await contextAt(size),
    opCtx = await contextAt(size);
  const member = await ownerCtx.newPage(),
    admin = await opCtx.newPage();
  const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
  const errors = [],
    labels = [];
  let stage = "prepare",
    page = member;
  const main = ".help-main",
    modal = ".help-dialog";
  const rail = mobile ? ".manager-drawer" : ".manager-rail";
  const nav = async (p) => {
    if (mobile) await tap(button(p, p === admin ? "운영 메뉴 열기" : "관리 메뉴 열기"));
    const panel = p.locator(rail);
    await panel.waitFor();
    return panel;
  };
  const layout = async (name, axe = false) => {
    const issues = await page.evaluate(() => {
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("overflow");
      for (const el of document.querySelectorAll(
        ".help-center,.help-meta,.help-tools,.help-tools>div,.help-ticket,.help-heading,.help-dialog,.help-dialog input,.help-dialog textarea,.help-actions,.manager-account a,.ops-nav a",
      )) {
        if (!el.getClientRects().length) continue;
        const rect = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 2 || rect.left < -1 || rect.right > innerWidth + 1)
          bad.push([el.className, el.clientWidth, el.scrollWidth]);
      }
      return bad;
    });
    assert.deepEqual(issues, [], stage);
    if (axe && [320, 390, 1440].includes(width))
      assert.deepEqual(await accessibilityIssues(page), [], "accessibility " + name);
    if ([320, 390, 1440].includes(width)) {
      await page.locator(".manager-account > div span,.help-sender").evaluateAll((nodes) =>
        nodes.forEach((node) => {
          node.textContent = "demo@example.test";
          node.removeAttribute("title");
        }),
      );
      await capture(page, "support-" + name + "-" + width);
    }
  };
  const post = async (p, token, data, expected, origin = base) => {
    const res = await p.request.post(api, {
      headers: { Origin: origin, ...(token ? { Authorization: token } : {}) },
      data,
    });
    assert.equal(res.status(), expected, "support action " + data.action);
    if (res.ok()) assert.match(res.headers()["cache-control"], /no-store/);
    return res.json();
  };
  try {
    for (const p of [member, admin]) {
      p.on("pageerror", (e) => errors.push(e.name));
      p.on("request", (r) => {
        if (r.url() === api) labels.push(r.postDataJSON().action);
      });
    }
    await post(member, undefined, { action: "list" }, 401);
    await auth.createUser({ uid: operatorId, email: manager.email, emailVerified: true });
    await auth.updateUser(operatorId, {
      providerToLink: {
        providerId: "google.com",
        uid: crypto.randomUUID(),
        email: manager.email,
        displayName: "운영자",
      },
    });
    stage = "member login";
    await member.goto("/login?next=" + encodeURIComponent("/dashboard"));
    const initial = member.waitForRequest((r) => r.url() === api && r.postDataJSON().action === "unread", {
      timeout: 55000,
    });
    await authenticate(member, user);
    const memberToken = (await initial).headers().authorization;
    await post(member, memberToken, { action: "list" }, 403, "https://example.org");
    await post(member, memberToken, { action: "queue", filter: "all" }, 403);
    await post(member, memberToken, { action: "list", ownerId: operatorId }, 400);
    stage = "account menu";
    const memberMenu = await nav(member);
    const link = memberMenu.locator(".manager-account > div + a[href='/dashboard/support']");
    await link.waitFor();
    assert.equal(await memberMenu.locator(".manager-account > a + button").innerText(), "로그아웃");
    await layout("menu");
    await tap(link);
    await member.locator(main + " .help-empty").waitFor();
    await layout("empty", true);
    stage = "compose";
    await tap(button(member, "문의하기"));
    const composer = member.locator(modal);
    const submit = button(composer, "문의 보내기");
    assert.ok(await submit.isDisabled());
    await composer.getByLabel("문의 유형").selectOption({ label: "홈페이지 제작" });
    await composer.getByLabel("제목").fill(subject);
    await composer.getByLabel("문의 내용").fill(body);
    await layout("compose", true);
    const sendBox = await submit.boundingBox();
    const container = await composer.boundingBox();
    assert.ok(
      sendBox.y >= container.y && sendBox.y + sendBox.height <= container.y + container.height,
      "submit action must fit inside the visible sheet",
    );
    if (width === 390) {
      member.once("dialog", (dialog) => dialog.dismiss());
      await tap(button(composer, "취소"));
      assert.equal(await composer.getByLabel("문의 내용").inputValue(), body);
      let lost = true;
      await member.route(api, async (route) => {
        if (lost && route.request().postDataJSON().action === "ask") {
          lost = false;
          const result = await route.fetch();
          assert.equal(result.status(), 200);
          await route.abort("failed");
        } else await route.continue();
      });
      await tap(submit);
      await composer.getByRole("alert").waitFor();
      assert.equal(await composer.getByLabel("문의 내용").inputValue(), body);
    }
    stage = "send";
    await tap(submit);
    await member.locator(".help-ticket").filter({ hasText: "답변 대기" }).waitFor();
    assert.equal(await member.locator(".help-ticket").count(), 1);
    const mine = await post(member, memberToken, { action: "list" }, 200);
    assert.equal(mine.tickets.length, 1);
    const id = mine.tickets[0].id;
    assert.ok(!mine.tickets[0].ownerId && !mine.tickets[0].sender);
    await post(member, memberToken, { action: "answer", id, answer: "무효" }, 403);
    page = admin;
    stage = "operator login";
    await admin.goto("/login?next=" + encodeURIComponent("/dashboard/admin"));
    await authenticate(admin, manager);
    await admin.locator(".ops-row").first().waitFor();
    const opMenu = await nav(admin);
    const support = opMenu.locator('[data-view="support"]');
    await support.getByText("답변 대기 1건").waitFor();
    await tap(support);
    stage = "queue";
    const pending = admin.locator(".help-ticket").filter({ hasText: subject });
    await pending.waitFor();
    await pending.getByText(user.email, { exact: true }).waitFor();
    await layout("queue", true);
    await tap(pending);
    const reply = admin.locator(modal);
    await reply.getByText(body, { exact: true }).waitFor();
    await reply.getByLabel("답변 내용").fill(response);
    await layout("reply", true);
    stage = "send answer";
    const sent = admin.waitForRequest((r) => r.url() === api && r.postDataJSON().action === "answer");
    await tap(button(reply, "답변 보내기"));
    const opToken = (await sent).headers().authorization;
    await admin.locator(".help-empty").waitFor();
    await admin.locator(".manager-rail [data-view=support] .ops-badges").waitFor({ state: "detached" });
    assert.deepEqual((await post(admin, opToken, { action: "list" }, 200)).tickets, []);
    await post(admin, opToken, { action: "read", id }, 404);
    await tap(button(admin, "답변 완료"));
    await pending.waitFor();
    await tap(pending);
    await reply.getByText(response, { exact: true }).waitFor();
    assert.equal(await reply.locator("textarea").count(), 0);
    await tap(button(reply, "확인"));
    stage = "new answer";
    page = member;
    await member.bringToFront();
    await member.evaluate(() => window.dispatchEvent(new Event("focus")));
    await member.locator(".help-ticket").getByText("새 답변").waitFor();
    await member.goto("/dashboard");
    const inboxMenu = await nav(member);
    const again = inboxMenu.locator(".manager-account a");
    await again.locator("b").getByText("1", { exact: true }).waitFor();
    await tap(again);
    await member.locator(".help-ticket").getByText("새 답변").waitFor();
    await tap(button(member, "새 답변"));
    await member.locator(".help-ticket").getByText("새 답변").waitFor();
    await layout("new", true);
    stage = "read answer";
    await tap(member.locator(".help-ticket"));
    await member.locator(modal).getByText(response, { exact: true }).waitFor();
    await member.locator(".manager-rail .manager-account b").waitFor({ state: "detached" });
    await layout("answer", true);
    await tap(button(member.locator(modal), "확인"));
    await member.locator(".help-empty").waitFor();
    await member.reload();
    await member.locator(".help-ticket").getByText("답변 완료").waitFor();
    await tap(member.locator(".help-ticket"));
    await member.locator(modal).getByText(response, { exact: true }).waitFor();
    assert.equal((await post(member, memberToken, { action: "unread" }, 200)).count, 0);
    assert.equal(labels.filter((v) => v === "answer").length, 1);
    assert.equal(labels.filter((v) => v === "read").length, 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS support",
      width,
      "member, operator, privacy, reply, badge, read, reload",
      width === 390 ? "retry" : "",
    );
  } catch (e) {
    process.exitCode = 1;
    console.error(
      "FAIL support",
      width,
      stage,
      e.message.replace(/[\w.-]+@[\w.-]+/g, "account").slice(0, 430),
      errors,
    );
    await capture(page, "support-failed-" + width).catch(() => {});
  } finally {
    await Promise.all([ownerCtx.close(), opCtx.close()]);
    await Promise.all([discard(user), discard(manager)]);
  }
}
const requested = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!requested.length || requested.includes(size[0])) await run(size);
} finally {
  await closeQA();
}
