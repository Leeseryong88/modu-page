// Create every supported slide through the real picker. Check rendering,
// field targeting on repeated sections, destination order, reload and preview.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, sizes } from "./editor-fixtures.mjs";
import {
  addSlide,
  assertLayout,
  capture,
  field,
  go,
  inspector,
  manage,
  closeMap,
  openLayout,
  openMap,
  saved,
  step,
} from "./editor-actions.mjs";

async function test(size) {
  const [width] = size,
    mobile = width < 900;
  const context = await contextAt(size);
  const p = await context.newPage(),
    user = identity(),
    errors = [];
  p.on("pageerror", (err) => errors.push(err.name));
  const canvas = p.locator(".work-canvas");
  const picked = canvas.locator("[data-part]");
  const button = canvas.locator(".slide-add-item");
  const activate = (locator) => (mobile ? locator.tap() : locator.click());
  const click = (selector) => activate(canvas.locator(selector).first());
  const editor = p.locator(".canvas-writing textarea");
  async function expectLayout(id, visible, label) {
    const row = (await openMap(p)).locator('[data-label="' + id + '"]');
    assert.equal(await row.count(), 1, label);
    assert.equal(await row.locator(".strip-layout").count(), visible ? 1 : 0, label);
    assert.equal(await canvas.locator(".slide-layout").count(), 0);
    await closeMap(p);
  }
  async function write(text) {
    await editor.waitFor();
    await editor.fill(text);
    await p.locator(".write-done").click();
    assert.ok((await picked.textContent()).includes(text), "inline result");
  }
  async function photo(target) {
    const row = canvas.locator('[data-picture="' + target + '"]');
    await activate(row);
    const choice = p.locator(".library-grid button").first();
    await choice.waitFor();
    const src = await choice.locator("img").getAttribute("src");
    await activate(choice);
    await row.locator("img").waitFor();
    assert.ok(
      (await row.locator("img").getAttribute("src")).split("?")[0] === src.split("?")[0],
      "chosen photo",
    );
  }
  let stage = "start";
  try {
    const first = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = first.ownerId;
    const kinds = ["services", "career", "reviews", "faq", "about", "projects", "schedule"];
    let anchor = "hero";
    const added = [];
    for (const kind of kinds) {
      stage = kind + " insert";
      const id = await addSlide(p, anchor, kind);
      added.push(id);
      assert.equal(await picked.getAttribute("data-part"), id);
      await assertLayout(p, stage);
      await expectLayout(id, false, "no layout for empty " + kind);
      const hasLibrary = kind !== "faq" && kind !== "reviews";
      assert.equal(await p.locator(".slide-tabs button").count(), hasLibrary ? 2 : 1);
      if (kind !== "about") await activate(button);
      stage = kind + " write";
      switch (kind) {
        case "services":
          await write("계절 한정 모닝커피");
          await click('[data-path="services.0.meta"]');
          await write("한 잔 4,000원");
          await click('[data-path="services.0.description"]');
          await write("창가 자리에서 만나요.");
          await photo(await canvas.locator("[data-picture]").first().getAttribute("data-picture"));
          break;
        case "career":
          await write("성수동에서 첫 매장 개점");
          await photo("career");
          await field(p, "career.0.period", "2023년 봄");
          break;
        case "reviews":
          await write("근처에서 쉬기 좋은 공간입니다.");
          await click('[data-path="reviews.0.author"]');
          await write("방문 손님");
          break;
        case "faq":
          await write("유모차로 들어갈 수 있나요?");
          await click('[data-path="faq.0.answer"]');
          await write("문턱이 없는 입구가 있어요.");
          break;
        case "about":
          await photo("about");
          await click("[data-path=about]");
          await write("아이와 함께 쉬어 가세요.");
          break;
        case "projects":
          await activate(p.locator(".library-grid button").first());
          await canvas.locator(".fo-frame img").waitFor();
          await click(".fo-caption h3");
          await write("어린이 독서 공간");
          break;
        case "schedule": {
          const dialog = p.locator(".event-dialog");
          await dialog.getByLabel("일정 이름").fill("책 읽는 토요일");
          await dialog.getByLabel("시작일").fill("2031-06-07");
          await dialog.getByLabel("시작 시각", { exact: false }).fill("13:00");
          await dialog.getByLabel("종료 시각", { exact: false }).fill("15:00");
          await dialog.getByLabel("장소", { exact: true }).fill("카페 2층");
          await dialog.locator("button[type=submit]").click();
          await dialog.waitFor({ state: "detached" });
          await canvas.getByText("책 읽는 토요일", { exact: false }).first().waitFor();
          break;
        }
      }
      const layout = { about: "right", services: "rows", reviews: "spotlight", projects: "strip" }[kind];
      await expectLayout(id, !!layout, "layout for " + kind);
      if (layout) {
        stage = kind + " layout";
        await openLayout(p, id);
        const dialog = p.locator('.slide-comparison[data-compare="layout"]');
        const before = await saved(p, uid, id);
        await dialog.locator('[data-preset="' + layout + '"]').click();
        assert.deepEqual(await saved(p, uid, id), before);
        await dialog.locator(".apply-appearance").click();
        await step(p, id);
      }
      const { draft } = await saved(p, uid, id);
      for (const key of [
        "name",
        "hero",
        "about",
        "projects",
        "services",
        "reviews",
        "career",
        "actions",
        "faq",
        "gallery",
        "serviceLayout",
        "aboutLayout",
      ])
        assert.deepEqual(draft[key], first.draft[key], kind + " unexpected edit at " + key);
      assert.deepEqual(draft.navigation.order.slice(0, added.length), added, "insert order");
      const value = draft.blocks?.find((b) => b.id === id)?.data;
      if (kind === "projects") assert.equal(value.projects[0].title, "어린이 독서 공간");
      if (kind === "services") assert.ok(value.services[0].image?.id);
      if (kind === "career") assert.equal(value.career[0].period, "2023년 봄");
      if (kind === "reviews") assert.equal(value.reviews[0].author, "방문 손님");
      if (kind === "faq") assert.equal(value.faq[0].answer, "문턱이 없는 입구가 있어요.");
      if (kind === "schedule") assert.equal(draft.schedule[0].place, "카페 2층");
      if (layout)
        assert.equal(
          value[
            { about: "aboutLayout", services: "serviceLayout", reviews: "reviewLayout", projects: "gallery" }[
              kind
            ]
          ],
          layout,
        );
      anchor = id;
      console.log("verified", width, kind);
    }
    stage = "contact remove";
    await go(p, "contact", false);
    await manage(p, "해당 영역 삭제하기");
    await go(p, "review");
    await saved(p, uid);
    await p.getByRole("button", { name: "비공개 저장", exact: true }).click();
    await p.getByRole("button", { name: "삭제하고 저장", exact: true }).click();
    await p.locator(".gs-review .removal-summary").waitFor({ state: "detached" });
    await saved(p, uid);
    stage = "contact insert";
    assert.equal(await (await openMap(p)).locator("[data-removed=contact]").count(), 0);
    await addSlide(p, anchor, "contact");
    await inspector(p);
    await expectLayout("contact", false, "no layout for contact");
    await field(p, "hours", "월요일부터 토요일까지");
    await field(p, "email", "coffee@example.test");
    const result = await saved(p, uid, "contact");
    assert.equal(result.draft.hours, "월요일부터 토요일까지");
    await p.reload();
    await step(p, "contact");
    assert.deepEqual((await saved(p, uid, "contact")).draft, result.draft);
    stage = "preview";
    await p.locator(".work-bar .button").click();
    await canvas.locator(".fo-header").waitFor();
    const visible = await picked.evaluateAll((rows) => rows.map((el) => el.dataset.part));
    assert.deepEqual(visible.slice(0, added.length + 2), ["hero", ...added, "contact"]);
    await assertLayout(p, "all additional slides");
    assert.deepEqual(errors, []);
    console.log("PASS all 8 slide types", width);
  } catch (e) {
    console.error(
      "FAIL slide types",
      width,
      stage,
      e.message.slice(0, 350),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
      errors,
    );
    process.exitCode = 1;
    await capture(p, "slide-types-fail-" + width).catch(() => {});
  } finally {
    await context.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes)
    if ((selected.length ? selected : [320, 1440]).includes(size[0])) await test(size);
} finally {
  await closeQA();
}
