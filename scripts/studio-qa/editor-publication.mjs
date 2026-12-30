// Exercise the actual public renderer on a disposable local Firebase instance.
// These publish-only checks are excluded from the independent creation count.
import assert from "node:assert/strict";
import { appendFile } from "node:fs/promises";
import {
  begin,
  browser,
  cases,
  catalog,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
  out,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, publish, review, saved } from "./editor-actions.mjs";

const run = process.env.QA_RUN || "publication";
assert.match(run, /^[a-z0-9-]{1,40}$/);
const choices = cases.filter((c) => c.kind === "example" || (c.kind === "industry" && !c.specialty));
const args = process.argv.slice(2).map(Number);
const work = args.length ? args : choices.map((_, i) => i);
const workers = Number(process.env.QA_WORKERS || 2);
assert.ok(Number.isInteger(workers) && workers >= 1 && workers <= 5);

async function localCopy(p, user, choice) {
  const first = await begin(p, choice, user);
  await compareSource(first, choice);
  await go(p, "menu");
  await field(p, "name", "우리 " + first.draft.name.slice(0, 22));
  await go(p, "contact");
  const email = "contact@example.test";
  await field(p, "email", email);
  await go(p, "review");
  const next = p.locator(".gs-bottom .gs-next");
  assert.ok(await next.isDisabled());
  for (const name of ["후기 영역 삭제하기", "예시 연락처만 지우기"]) {
    const clear = p.getByRole("button", { name, exact: true });
    if (await clear.count()) await clear.click();
  }
  await review(p);
  const checked = await saved(p, first.ownerId, "review");
  assert.equal(checked.draft.email, email);
  assert.ok(!checked.draft.phone && !checked.draft.kakao);
  assert.ok(await next.isEnabled(), "review did not unlock after required replacements");
  const { site } = await publish(p, first.ownerId);
  assert.ok(!site.published.reviews?.length);
  assert.equal(site.published.email, email);
  assert.deepEqual(site.published.projects, first.draft.projects);
  return site;
}
async function inspect(p, site) {
  await p.goto("/" + site.slug);
  const root = p.locator(".business-site");
  await root.waitFor();
  const mail = root.locator('a[href="mailto:contact@example.test"]');
  await mail.first().waitFor({ state: "attached" });
  const c = site.published;
  assert.ok((await root.textContent()).includes(c.name));
  assert.equal(await root.locator('[data-part="reviews"], a[href^="tel:"]').count(), 0);
  const order = await root.locator("[data-part]").evaluateAll((list) => list.map((el) => el.dataset.part));
  const expected = ["hero", ...catalog.sectionsFor(c, false)];
  assert.deepEqual(order, expected);
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.querySelectorAll(".business-site img")].map((img) => {
        img.loading = "eager";
        return img.decode();
      }),
    );
  });
  const widths = [];
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await assertLayout(p, "local visitor " + width);
    const faults = await root.evaluate((site) => {
      const issues = [];
      for (const el of site.querySelectorAll(
        ".fo-header,.fo-brand,[data-part],h1,h2,h3,.business-tagline,.fo-footer,.fo-strip .fo-frame",
      )) {
        if (!el.clientWidth || !el.getClientRects().length) continue;
        // A horizontal photo strip exposes a card by scrolling. Bring each
        // card into view and measure both image and title against the strip.
        const strip = el.closest(".fo-strip");
        const edge = strip?.getBoundingClientRect();
        if (strip) {
          const target = el.closest("article").getBoundingClientRect();
          strip.scrollTo({ left: strip.scrollLeft + target.left - edge.left, behavior: "instant" });
        }
        const rect = el.getBoundingClientRect();
        if (
          rect.left < Math.max(0, edge?.left ?? 0) - 1 ||
          rect.right > Math.min(innerWidth, edge?.right ?? innerWidth) + 1 ||
          (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX === "hidden")
        )
          issues.push([el.dataset.part || el.className || el.tagName, el.clientWidth, el.scrollWidth]);
      }
      for (const strip of site.querySelectorAll(".fo-strip"))
        strip.scrollTo({ left: 0, behavior: "instant" });
      return issues;
    });
    assert.deepEqual(faults, [], "clipped at " + width + " " + JSON.stringify(faults.slice(0, 4)));
    widths.push(width);
  }
  return widths;
}
async function test(index) {
  const user = identity();
  const choice = choices[index];
  const label = choice.slug || choice.title;
  const result = { index, label, pass: false };
  let owner, visitor, page;
  try {
    owner = await contextAt([1440, 900]);
    visitor = await contextAt(sizes[0]);
    const p = await owner.newPage();
    const v = await visitor.newPage();
    const errors = [];
    for (const current of [p, v]) current.on("pageerror", (e) => errors.push(e.name));
    page = p;
    const site = await localCopy(p, user, choice);
    page = v;
    result.widths = await inspect(v, site);
    assert.deepEqual(errors, []);
    result.pass = true;
  } catch (error) {
    process.exitCode = 1;
    console.error(
      "FAIL publication",
      index,
      label,
      error.name,
      error.message.split("\n").slice(0, 5).join(" ").slice(0, 195),
      error.stack.split("\n").find((l) => l.includes("editor-publication.mjs")),
    );
    if (page) await capture(page, run + "-" + index).catch(() => {});
  } finally {
    const closed = await Promise.allSettled([owner?.close(), visitor?.close()]);
    if (closed.some((r) => r.status === "rejected")) {
      process.exitCode = 1;
      result.pass = false;
      console.error("FAIL closing publication browser contexts", index, label);
    }
    try {
      await cleanup(user);
      result.cleaned = true;
    } catch (error) {
      process.exitCode = 1;
      result.pass = false;
      result.cleaned = false;
      console.error("FAIL publication cleanup", index, label, error.code ?? error.name);
    }
    await appendFile(out + "/" + run + ".jsonl", JSON.stringify(result) + "\n");
    if (result.pass && result.cleaned) console.log("PASS publication", index, label, result.widths.length);
  }
}
async function worker() {
  while (work.length && browser.isConnected()) await test(work.shift());
}
try {
  // A failing worker must not close the shared browser under its peers.
  const results = await Promise.allSettled(Array.from({ length: workers }, worker));
  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }
  assert.equal(work.length, 0, "Browser stopped before publication checks finished");
} finally {
  await closeQA();
}
