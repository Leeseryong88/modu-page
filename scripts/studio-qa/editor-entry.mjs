// Exercise the home carousel and the saved gallery separately from full creations.
// These short checks do not count toward the independent production scenarios.
import assert from "node:assert/strict";
import {
  authenticate,
  base,
  catalog,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, saved, step } from "./editor-actions.mjs";

const label = process.env.QA_RUN || "entry";
assert.match(label, /^[a-z0-9-]{1,40}$/);
const { galleryExamples } = catalog;
async function start(p, user, i) {
  const width = sizes[i][0],
    variant = i % 4;
  const calls = [];
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/start") calls.push(r.postDataJSON());
  });
  const input = async (button) => (width <= 768 ? button.tap() : button.click());
  await p.goto("/");
  await assertLayout(p, "home");
  // Check the visible instructions against current controls before starting.
  for (const [question, answer] of [
    ["어떤 내용을", "슬라이드 추가"],
    ["표지 제목이나", "연필"],
    ["디자인을 바꾸기", "적용"],
    ["사진을 한 번에", "60장"],
    ["편집 중인 사진", "비공개 초안"],
  ]) {
    const panel = p.locator(".mp-faq details").filter({ hasText: question });
    const trigger = panel.locator("summary");
    await input(trigger);
    await panel.locator("p").waitFor();
    assert.ok((await panel.locator("p").textContent()).includes(answer));
    await assertLayout(p, "answer " + question);
    await input(trigger);
  }
  const buttons = p.locator(".mp-designs button");
  assert.equal(await buttons.count(), 8);
  const link = p.locator('.mp-caption [data-guide="example"]');
  const original = galleryExamples[i];
  const dialog = p.locator(".site-example-dialog");
  const fromPicker = variant === 2;
  const selected = fromPicker
    ? { kind: "industry", title: "꽃집", specialty: "플로리스트" }
    : { kind: "example", slug: variant === 3 ? "workshop" : original.slug };
  if (variant === 0 || variant === 1) {
    await input(buttons.nth(i));
    await p.locator(".mp-designs button[aria-pressed=true]").filter({ hasText: original.category }).waitFor();
    assert.ok(decodeURIComponent(await link.getAttribute("href")).includes("example=" + selected.slug));
    if (variant === 0) await input(link);
    else {
      await input(p.locator(".mp-caption > button"));
      await dialog
        .locator(".site-example-dialog-heading")
        .getByText(original.content.name, { exact: false })
        .first()
        .waitFor();
      await assertLayout(p, "home dialog");
      await input(dialog.locator(".example-use"));
    }
  } else if (fromPicker) {
    await input(p.locator(".mp-entry .mp-cta"));
  } else {
    await input(p.locator('.mp-entry a[href="/examples"]'));
    const gallery = p.locator(".gx-grid article");
    await gallery.first().waitFor();
    assert.equal(await gallery.count(), galleryExamples.length);
    const card = p.locator('[data-example="workshop"]');
    await input(card.locator(".gx-save"));
    await input(p.locator(".gx-tools button"));
    assert.equal(await gallery.count(), 1);
    await input(card.locator(".gx-cover"));
    await dialog.locator(".example-use").waitFor();
    await assertLayout(p, "saved example");
    await input(dialog.locator(".example-use"));
  }
  await authenticate(p, user);
  let finish;
  if (fromPicker) {
    const search = p.locator(".cg-search input");
    await search.fill(selected.specialty);
    await p.locator('[data-suggested="꽃집"]').waitFor();
    finish = () => search.press("Enter");
  } else {
    await dialog.locator(".ts-decision").waitFor();
    assert.ok(
      (await dialog.locator(".site-example-dialog-heading").textContent()).includes(
        catalog.resolveTemplate(selected).content.name,
      ),
    );
    finish = () => input(dialog.locator(".ts-decision .button").last());
  }
  await assertLayout(p, "confirmation");
  assert.equal(calls.length, 0);
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start"),
    finish(),
  ]);
  assert.equal(response.status(), 200);
  const site = await response.json();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].template, selected);
  await compareSource(site, selected);
  await step(p, "hero");
  await go(p, "menu");
  const name = "첫 화면부터 " + width;
  await field(p, "name", name);
  await go(p, "hero");
  assert.deepEqual((await saved(p, site.ownerId, "hero")).draft, { ...site.draft, name });
  // Re-enter from the home page, this time as an existing signed-in owner.
  await p.goto("/");
  await input(p.locator(".mp-entry .mp-cta"));
  const search = p.locator(".cg-search input");
  await search.fill("헬스장");
  await input(p.locator('[data-template="헬스장"]'));
  await input(p.getByRole("button", { name: "기존 초안과 비교", exact: true }));
  await dialog.locator(".site-example-dialog-heading").filter({ hasText: name }).waitFor();
  await input(p.getByRole("button", { name: "기존 초안 유지", exact: true }));
  await step(p, "hero");
  assert.equal(calls.length, 1);
  assert.deepEqual((await saved(p, site.ownerId)).draft, { ...site.draft, name });
}

async function browse(p, example) {
  await p.goto("/examples/" + example.slug);
  const site = p.locator(".business-site");
  await site.waitFor();
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.querySelectorAll(".business-site img")].map((image) => {
        image.loading = "eager";
        return image.decode();
      }),
    );
  });
  assert.ok((await site.textContent()).includes(example.content.name));
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await assertLayout(p, example.slug + " " + width);
    const start = p.locator(".example-use");
    const box = await start.boundingBox();
    assert.ok(
      box && box.x >= -1 && box.width + box.x <= width + 1 && box.height >= 32,
      example.slug + " start at " + width,
    );
  }
}

const args = process.argv.slice(2);
const all = args.length === 0;
async function check(id, size, task) {
  const ctx = await contextAt(size);
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  const user = identity();
  try {
    await task(p, user);
    assert.deepEqual(errors, []);
    console.log("PASS entry", id);
  } catch (error) {
    process.exitCode = 1;
    console.log(
      "FAIL entry",
      id,
      error.name,
      error.message.split("\n").slice(0, 4).join(" ").slice(0, 255),
      error.stack.split("\n").find((l) => l.includes("editor-entry")),
    );
    await capture(p, label + "-" + id).catch(() => {});
  } finally {
    await ctx.close();
    if (id.startsWith("home-")) await cleanup(user);
  }
}

try {
  for (const [i, size] of sizes.entries()) {
    if (all || args.includes(String(size[0])))
      await check("home-" + size[0], size, (p, user) => start(p, user, i));
  }
  for (const example of galleryExamples) {
    if (all || args.includes(example.slug) || args.includes("gallery"))
      await check(example.slug, sizes[0], (p) => browse(p, example));
  }
} finally {
  await closeQA();
}
