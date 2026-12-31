// Each pass creates a new emulator account, starts from the public gallery,
// edits through the real controls, reads the saved copy back and removes it.
import { creationCases as cases } from "./editor-catalog.mjs";
import assert from "node:assert/strict";
import { appendFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import {
  begin,
  browser,
  catalog,
  cleanup,
  closeQA,
  compareSource,
  contextAt,
  identity,
  out,
  sizes,
  base,
} from "./editor-fixtures.mjs";
import {
  openMap,
  assertLayout,
  capture,
  changeStructure,
  editEvent,
  field,
  go,
  saved,
  step,
  upload,
  view,
} from "./editor-actions.mjs";

const label = process.env.QA_RUN || "browser";
assert.match(label, /^[a-z0-9-]{1,40}$/);
const report = out + "/" + label + ".jsonl";
const selected = process.argv.slice(2).map(Number);
const queue = selected.length ? selected : cases.map((_, i) => i);
const concurrency = Number(process.env.QA_WORKERS || 1);
assert.ok(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 6);
assert.ok(queue.every((i) => cases[i]));
const verbose = !!selected.length && selected.length <= 10;
const bodyKeys = {
  projects: ["projects.0.title", "projects.0.description"],
  services: ["services.0.title", "services.0.meta"],
  career: ["career.0.title", "career.0.detail"],
  faq: ["faq.0.question", "faq.0.answer"],
  reviews: ["reviews.0.quote", "reviews.0.author"],
  about: ["headings.aboutTitle", "about"],
  contact: ["hours", "address"],
};

function setIn(draft, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  let node = draft;
  for (const key of keys) node = node[key] ??= {};
  node[last] = value;
}

function compareDraft(actual, expected, stage) {
  const differences = [...new Set([...Object.keys(actual), ...Object.keys(expected)])].filter(
    (key) => !isDeepStrictEqual(actual[key], expected[key]),
  );
  if (differences.includes("navigation"))
    assert.deepEqual(actual.navigation, expected.navigation, stage + " changed navigation");
  assert.deepEqual(differences, [], stage + " changed " + differences.join(", "));
}

async function create(index, choice, viewport, user, result, progress) {
  const context = await contextAt(viewport);
  const p = await context.newPage();
  const errors = [];
  let startRequest;
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/start" && r.method() === "POST") startRequest = performance.now();
  });
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("response", (r) => {
    const url = new URL(r.url());
    if (url.origin === base && r.status() >= 400 && url.pathname.startsWith("/api/"))
      errors.push(r.status() + " " + url.pathname.split("/").slice(1, 3).join("/"));
  });
  try {
    const original = await begin(p, choice, user, progress);
    // From template request to the first editable object in this demo environment.
    assert.ok(startRequest);
    await p.locator('.work-canvas [data-part="hero"] h1').click({ trial: true });
    result.openMs = Math.round(performance.now() - startRequest);
    const { ownerId, draft } = original;
    progress("source");
    result.originalPhotos = await compareSource(original, choice);
    const order = catalog.editorSteps(draft);
    const sections = order.slice(3, -1);
    assert.equal(sections.at(-1), "contact");
    await step(p, "hero");
    const map = await openMap(p);
    const regions = await map
      .locator(".strip-zone")
      .evaluateAll((nodes) => nodes.map((el) => el.dataset.region));
    assert.deepEqual(regions, order.slice(1, -1));
    assert.deepEqual(
      await map
        .locator("g[data-link] path")
        .evaluateAll((nodes) => nodes.map((n) => n.parentNode.dataset.link)),
      regions,
    );
    assert.equal(await map.locator(".go-sheet").evaluate((el) => el.offsetWidth), viewport[0]);
    await map.locator('[data-step="menu"]').click();
    await step(p, "menu");

    progress("name");
    const name =
      (index % 13 === 0 ? "다양한이웃들과함께나누는아주긴홈페이지이름" : "동네 " + draft.name.slice(0, 11)) +
      " " +
      (index + 1);
    let expected = structuredClone(draft);
    expected.name = name;
    await field(p, "name", name);
    const named = await saved(p, ownerId, "menu");
    compareDraft(named.draft, expected, "first name input");
    progress("menu");
    const first = catalog.menuSections(draft)[0];
    const menuName = await changeStructure(p, index, first);
    const structured = await saved(p, ownerId, "menu");
    assert.equal(structured.draft.navigation.names[first], menuName);
    assert.deepEqual(catalog.editorSteps(structured.draft), order);
    expected.navigation = structured.draft.navigation;
    const addition = structured.draft.blocks.at(-1);
    assert.equal(addition.kind, "about");
    assert.equal(addition.data.about, "작성 중인 임시 안내 " + index);
    assert.deepEqual(expected.navigation.pendingRemoval, [addition.id]);
    assert.ok(expected.navigation.hidden.includes(addition.id));
    expected.blocks = [...(expected.blocks ?? []), addition];
    compareDraft(structured.draft, expected, "menu");
    await go(p, "hero");

    progress("hero");
    const purpose = p.locator(".sidebar-body [data-field=industry]");
    const coverNode = p.locator('.work-canvas [data-part="hero"]');
    const design = () =>
      coverNode.evaluate((el) => {
        const host = el.closest(".business-site");
        const style = getComputedStyle(el.querySelector("h1"));
        return [host.className, host.getAttribute("style"), el.className, style.fontFamily, style.color];
      });
    const layout = await design();
    const nextIndustry = draft.industry === "카페" ? "전문가·상담" : "카페";
    await purpose.selectOption(nextIndustry);
    assert.deepEqual(await design(), layout, "design after changing purpose");
    compareDraft(
      (await saved(p, ownerId, "hero")).draft,
      { ...expected, industry: nextIndustry },
      "changed industry",
    );
    await purpose.selectOption(draft.industry);
    expected.specialty =
      (choice.specialty || choice.title || draft.specialty || draft.industry) + " · 함께하는 이웃";
    await field(p, "specialty", expected.specialty);
    compareDraft((await saved(p, ownerId, "hero")).draft, expected, "changed specialty");
    const tagline = (choice.specialty || choice.title || draft.name) + " 소식을 전해요 " + (index + 1);
    await field(p, "tagline", tagline);
    assert.ok(
      (await p.locator('.work-canvas [data-part="hero"]').textContent()).includes(tagline),
      "real time tagline",
    );
    expected.tagline = tagline;
    expected.heroTitle = "우리의 하루 " + (index + 1);
    await field(p, "heroTitle", expected.heroTitle);
    assert.equal(await p.locator('.work-canvas [data-part="hero"] h1').textContent(), expected.heroTitle);
    await field(p, "subtitle", "오늘부터 함께하는 이야기");
    expected.subtitle = "오늘부터 함께하는 이야기";
    const hero = p.locator('.sidebar-body [data-placement="hero"]');
    const picture = p.locator(".work-canvas .slide-change-photo,.work-canvas .fo-add-hero").first();
    progress("photo");
    const photo1 = await upload(p, picture, index);
    const photo2 = await upload(p, hero, index + 3);
    assert.notEqual(photo1.id, photo2.id);
    expected.hero = photo2;
    if (expected.textCover) expected.textCover = false;
    const cover = await saved(p, ownerId, "hero");
    compareDraft(cover.draft, expected, "hero photo");
    await go(p, sections[0]);
    await go(p, "hero");
    await field(p, "tagline", tagline + "!");
    expected.tagline = tagline + "!";
    await go(p, sections[0]);
    result.uploads = 2;

    for (const [i, id] of sections.entries()) {
      progress(id);
      const title = "함께하는 " + (index + 1) + "번째 이야기";
      const values = {
        projects: [title, "햇살이 드는 곳에서 기록한 오후"],
        services: [title, index + 1 + ",000원"],
        career: [title, "지역 활동과 운영을 맡았어요"],
        faq: ["방문은 어떻게 하나요?", "메뉴에서 먼저 문의해주세요. " + (index + 1)],
        reviews: ["따뜻한 안내를 받았어요. " + (index + 1), "연습 고객"],
        about: [title, "차근차근 시작한 우리 동네 이야기 " + (index + 1)],
        contact: ["화요일에서 금요일 11시부터 6시까지", "연습 공간 " + (index + 1) + "호"],
      };
      if (id === "schedule") {
        await editEvent(p, index, title);
        const event = [...expected.schedule].sort((a, b) => a.date.localeCompare(b.date))[0];
        Object.assign(event, {
          title,
          date: "2031-08-" + String((index % 27) + 1).padStart(2, "0"),
          until: "",
          start: "13:00",
          end: "14:30",
          place: "연습실 " + (index + 1),
        });
      } else {
        assert.ok(bodyKeys[id], id);
        for (const [j, key] of bodyKeys[id].entries()) {
          if (key === "about") await field(p, key, "");
          await field(p, key, values[id][j]);
          setIn(expected, key, values[id][j]);
        }
      }
      if (id === "projects") {
        const target = p.locator('.sidebar-body [data-field="projects.0.image"]');
        const image = await upload(p, target, index + 11);
        expected.projects[0].image = image;
        result.uploads++;
      }
      await assertLayout(p, id + " edited");
      await go(p, sections[i + 1] || "review");
    }
    progress("review");
    result.sections = sections;
    await p.locator(".gs-review").waitFor();
    assert.ok((await p.locator(".gs-review .gs-check").count()) > 0);
    assert.ok(await p.locator(".gs-bottom .gs-next").isDisabled(), "no unchecked sample publication");
    await p.locator(".gs-bottom").getByRole("button", { name: "비공개 저장" }).click();
    progress("confirm deletion");
    await p.getByRole("button", { name: "삭제하고 저장", exact: true }).click();
    progress("private save");
    // The confirmation dialog and the review can both be on screen until
    // the save finishes. Wait for both summaries, including the closing animation.
    await p.waitForFunction(() => !document.querySelector(".removal-summary"));
    expected = catalog.finishSections(expected);
    assert.equal(expected.blocks.length, draft.blocks?.length ?? 0);
    assert.ok(!expected.navigation.pendingRemoval);
    const before = await saved(p, ownerId, "review");
    compareDraft(before.draft, expected, "section edits");
    assert.equal(before.published, null);
    assert.equal(before.guide.mode, "free");
    assert.equal(before.guide.current, "review");
    assert.deepEqual(before.guide.done, []);
    progress("preview");
    await view(p, name);
    await step(p, "review");
    await saved(p, ownerId, "review");
    progress("restore");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site" && r.request().method() === "GET"),
      p.reload({ waitUntil: "domcontentloaded" }),
    ]);
    await step(p, "review");
    const restored = await response.json();
    assert.deepEqual(restored.guide, before.guide);
    compareDraft(restored.draft, expected, "reload");
    await go(p, "hero");
    assert.equal(await p.locator('.sidebar-body [data-field="tagline"]').inputValue(), expected.tagline);
    await go(p, "projects");
    await p.locator(".sidebar-body .cp-row summary").first().click();
    assert.equal(
      await p.locator('.sidebar-body [data-field="projects.0.title"]').inputValue(),
      expected.projects[0].title,
    );
    await go(p, "review");
    const final = await saved(p, ownerId, "review");
    compareDraft(final.draft, expected, "reopen");
    result.revision = final.revision;
    assert.deepEqual(errors, []);
  } catch (error) {
    await capture(p, label + "-failure-" + index).catch(() => {});
    if (verbose)
      console.log(
        index,
        "errors",
        errors,
        "status",
        await p
          .locator(".studio-save")
          .getAttribute("aria-label", { timeout: 400 })
          .catch(() => ""),
      );
    throw error;
  } finally {
    await context.close();
  }
}

let count = 0,
  failed = 0;
async function worker() {
  // Do not generate failure records for scenarios that were never started
  // if the shared browser exits during a run. Always clean active accounts.
  while (queue.length && browser.isConnected()) {
    const index = queue.shift();
    const choice = cases[index];
    const viewport = sizes[Number(process.env.QA_WIDTH_INDEX ?? index % sizes.length)];
    const user = identity();
    const result = { index, choice, viewport, pass: false, cleaned: false };
    const start = Date.now();
    const progress = (stage) => {
      result.stage = stage;
      if (verbose) console.log(index, stage);
    };
    try {
      await create(index, choice, viewport, user, result, progress);
      result.pass = true;
      result.stage = "complete";
    } catch (e) {
      result.failure = e.name + " " + (e.message || "").split("\n")[0].slice(0, 160);
      if (verbose)
        console.log(
          e.message.slice(0, 650),
          e.stack
            ?.split("\n")
            .filter((line) => line.includes("studio-qa/"))
            .slice(0, 3),
        );
    }
    try {
      await cleanup(user);
      result.cleaned = true;
    } catch (e) {
      result.pass = false;
      result.failure = "cleanup " + e.name;
    }
    if (!result.pass) failed++;
    count++;
    result.ms = Date.now() - start;
    await appendFile(report, JSON.stringify(result) + "\n");
    console.log(
      count,
      index,
      choice.specialty || choice.title || choice.slug,
      viewport[0],
      result.pass ? "PASS" : result.stage + " " + result.failure,
      Math.ceil(result.ms / 1000) + "s",
    );
  }
}

try {
  const workers = await Promise.allSettled(Array.from({ length: concurrency }, worker));
  for (const result of workers) if (result.status === "rejected") throw result.reason;
  console.log({ count, failed, notStarted: queue.length });
  assert.equal(queue.length, 0, "Browser stopped before all scenarios were started");
  if (failed) process.exitCode = 1;
} finally {
  await closeQA();
}
