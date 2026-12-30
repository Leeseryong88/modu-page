// Real pointer/touch gestures, the media library, and a published local copy.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, identity, photos, sizes } from "./editor-fixtures.mjs";
import { capture, field, go, review, publish, saved, step, assertLayout } from "./editor-actions.mjs";

async function gesture(p, el, dx, dy, touch) {
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  if (touch) {
    const session = await p.context().newCDPSession(p);
    try {
      const dispatch = (type, points) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints: points });
      await dispatch("touchStart", [{ x, y }]);
      for (let i = 1; i <= 6; i++)
        await dispatch("touchMove", [{ x: x + (i * dx) / 6, y: y + (i * dy) / 6 }]);
      await dispatch("touchEnd", []);
    } finally {
      await session.detach();
    }
  } else {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 6 });
    await p.mouse.up();
  }
}

async function workspace(size) {
  const user = identity();
  const width = size[0],
    mobile = width <= 768;
  const context = await contextAt(size);
  const p = await context.newPage();
  const errors = [];
  const frame = p.locator(".work-canvas");
  const tools = p.locator(".insert-ribbon");
  const tool = (name) => tools.getByRole("button", { name, exact: true });
  const mode = async () => {
    if (width < 1024) await p.locator(".gs-jump").click();
    await p.locator(".mode-slider .gs-toggle").click();
  };
  async function selectionInView(stage) {
    const metrics = await frame.evaluate((el) => {
      const box = el.querySelector(".free-frame[data-active=true]").getBoundingClientRect();
      const view = el.getBoundingClientRect();
      const header = el.querySelector(".fo-header")?.getBoundingClientRect();
      return {
        y: box.top + box.height / 2,
        top: Math.max(view.top, header?.bottom ?? 0),
        bottom: view.bottom,
      };
    });
    assert.ok(metrics.y > metrics.top && metrics.y < metrics.bottom, stage + " " + JSON.stringify(metrics));
  }
  const check = async (stage) => {
    await assertLayout(p, stage);
    const problems = await p.evaluate(() => {
      const nodes = document.querySelectorAll(
        ".insert-ribbon,.insert-ribbon button,.sidebar-tabs,.object-tools,.library-grid,.strip-viewport",
      );
      return Array.from(nodes)
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
        .map((el) => [el.className, el.scrollWidth, el.clientWidth]);
    });
    assert.deepEqual(problems, [], stage);
  };
  p.on("pageerror", (e) => errors.push(e.name + " " + e.message.slice(0, 80)));
  try {
    const first = await begin(p, { kind: "example", slug: "cafe" }, user);
    const uid = first.ownerId;
    await go(p, "menu");
    await field(p, "name", "동네의 커피와 구움과자");
    await go(p, "hero");
    await mode();
    await tools.waitFor();
    await check("ribbon");
    if (mobile) await tool("사진 넣기").tap();
    const grid = p.locator(".library-grid");
    await grid.locator("button").first().waitFor();
    await capture(p, "free-library-" + width);
    const files = p.locator(".library-upload input[type=file]");
    await files.setInputFiles([photos[7], photos[8]]);
    await p.getByText("보관함에 2장 등록", { exact: true }).waitFor();
    const initial = await saved(p, uid);
    assert.equal(initial.guide.mode, "free");
    assert.deepEqual(initial.draft.projects, first.draft.projects);
    assert.equal(initial.draft.objects, undefined);
    const added = grid.locator("button").first();
    const src = await added.locator("img").getAttribute("src");
    if (mobile) await added.tap();
    else await added.click();
    const image = frame.locator(".free-frame").first();
    await image.waitFor();
    await check("photo");
    await selectionInView("insert photo");
    const inserted = (await saved(p, uid)).draft.objects[0];
    assert.ok(src.includes(inserted.image.id));
    assert.equal(inserted.type, "image");
    assert.equal(inserted.part, "hero");
    await gesture(p, image, 28, 23, mobile);
    const moved = (await saved(p, uid)).draft.objects[0];
    assert.ok(moved.x > inserted.x && moved.y > inserted.y, "move");
    // Resize toward the larger gap. The opposite edge can be flush with
    // the bottom of a short hero and must stay within the section.
    const up = moved.y > 100 - moved.y - moved.height;
    await gesture(p, image.locator('[data-handle="' + (up ? "ne" : "se") + '"]'), 25, up ? -18 : 18, mobile);
    const sized = (await saved(p, uid)).draft.objects[0];
    assert.ok(sized.width > moved.width && sized.height > moved.height, "resize");
    await p.locator('.work-history [aria-label="실행 취소"]').click();
    assert.deepEqual((await saved(p, uid)).draft.objects, [moved]);
    await p.locator('.work-history [aria-label="다시 실행"]').click();
    assert.deepEqual((await saved(p, uid)).draft.objects, [sized]);
    await image.click();
    if (mobile) await tool("사진 편집").click();
    const props = p.locator(".object-tools");
    await props.getByRole("button", { name: "둥글게" }).click();
    await selectionInView("edit photo");
    await props.getByRole("button", { name: "구도 조절" }).click();
    const crop = p.locator(".image-crop-dialog");
    await crop.getByRole("button", { name: "사진 전체 보기" }).click();
    await crop.getByRole("button", { name: "적용하기" }).click();
    await crop.waitFor({ state: "detached" });
    await props.getByLabel("사진 설명").fill("가게 모습");
    await grid.locator("button").nth(1).click();
    const replacement = (await saved(p, uid)).draft.objects[0];
    assert.notEqual(replacement.image.id, inserted.image.id);
    assert.equal(replacement.round, 6);
    assert.equal(replacement.alt, "가게 모습");
    assert.equal(replacement.image.crop.fit, "contain");
    assert.deepEqual({ ...replacement, image: sized.image, round: 0, alt: "" }, sized);
    await tool("완료").click();

    await tool("글상자").click();
    const copy = "매일 오전 9시부터 열어요";
    const text = frame.locator(".free-frame").last();
    const input = text.locator("textarea");
    await input.fill(copy);
    await input.press("Control+Enter");
    await tool("글자 서식").click();
    await props.getByRole("button", { name: "왼쪽 정렬" }).click();
    await props.getByRole("button", { name: "글자 크게" }).click();
    await props.getByRole("button", { name: "투명 배경" }).click();
    await props.getByRole("button", { name: "굵게" }).click();
    await check("text style");
    await selectionInView("edit text");
    if (width === 1440 || width === 390) await capture(p, "free-type-" + width);
    await tool("복제").click();
    assert.equal(await frame.locator(".free-frame").count(), 3);
    await tool("삭제").click();
    assert.equal(await frame.locator(".free-frame").count(), 2);
    const typed = (await saved(p, uid)).draft.objects[1];
    assert.equal(typed.align, "left");
    assert.equal(typed.size, 34);
    assert.equal(typed.text, copy);
    assert.equal(typed.fill, null);
    assert.equal(typed.bold, false);
    await text.press("Shift+ArrowUp");
    const shifted = (await saved(p, uid)).draft.objects[1];
    assert.ok(shifted.y < typed.y);
    await tool("완료").click();
    if (width >= 1024) {
      const map = p.locator(".gs-rail");
      assert.equal(await map.locator(".go-sheet .layer-copy").textContent(), copy);
      await map.locator("[data-step=about]").click();
      assert.ok(await frame.locator("[data-part=about].fo-selected").isVisible());
      await map.locator("[data-step=hero]").click();
    }
    await saved(p, uid);
    await p.reload();
    await tools.waitFor();
    const restored = await saved(p, uid);
    assert.deepEqual(restored.draft.objects, [replacement, shifted]);
    assert.deepEqual(restored.draft.projects, first.draft.projects);
    await mode();
    await step(p, "hero");
    await go(p, "review");
    for (const name of ["후기 영역 삭제하기", "예시 연락처만 지우기"]) {
      const button = p.getByRole("button", { name, exact: true });
      if (await button.count()) await button.click();
    }
    await review(p);
    await check("review");
    if (width === 1440 || width === 390) await capture(p, "free-review-" + width);
    const { site } = await publish(p, uid);
    assert.deepEqual(site.published.objects, [replacement, shifted]);
    await p.goto("/" + site.slug);
    const visitor = p.locator(".business-site");
    await visitor.locator(".layer-copy").waitFor();
    assert.equal(await visitor.locator(".layer-copy").textContent(), copy);
    const photo = visitor.getByAltText("가게 모습");
    await photo.evaluate((i) => i.decode());
    const url = await photo.getAttribute("src");
    assert.ok(url.includes(replacement.image.id));
    assert.equal(await visitor.locator(".free-frame,[data-handle]").count(), 0);
    for (const [w, h] of sizes) {
      await p.setViewportSize({ width: w, height: h });
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await assertLayout(p, "public free " + w);
      assert.equal(
        await visitor.locator(".layer-box").evaluateAll((nodes) =>
          nodes.every((node) => {
            const parent = node.closest("[data-part]").getBoundingClientRect(),
              rect = node.getBoundingClientRect();
            const copy = node.querySelector(".layer-copy");
            return (
              (!copy ||
                (copy.scrollHeight <= copy.clientHeight + 1 && copy.scrollWidth <= copy.clientWidth + 1)) &&
              rect.left >= parent.left - 1 &&
              rect.right <= parent.right + 1 &&
              rect.top >= parent.top - 1 &&
              rect.bottom <= parent.bottom + 1
            );
          }),
        ),
        true,
        "public bounds " + w,
      );
    }
    assert.deepEqual(errors, []);
    console.log("PASS free creation", width, "public at", sizes.length, "sizes");
  } catch (e) {
    console.error(
      "FAIL",
      width,
      e.message.slice(0, 235),
      e.stack.match(/editor-[^\s)]+mjs:\d+/g)?.slice(-3),
      errors,
    );
    process.exitCode = 1;
    await capture(p, "free-failed-" + width).catch(() => {});
  } finally {
    await context.close();
    await cleanup(user);
  }
}
const selected = process.argv.slice(2).map(Number);
try {
  for (const size of sizes) if (!selected.length || selected.includes(size[0])) await workspace(size);
} finally {
  await closeQA();
}
