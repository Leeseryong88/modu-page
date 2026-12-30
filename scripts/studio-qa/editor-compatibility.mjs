// Optional two-build regression. The previous application and this one must
// point to the same disposable, loopback-only Firebase emulator suite.
import assert from "node:assert/strict";
import { appendFile } from "node:fs/promises";
import {
  authenticate,
  base,
  browser,
  catalog,
  cleanup,
  closeQA,
  contextAt,
  db,
  identity,
  out,
  sizes,
} from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, saved, step } from "./editor-actions.mjs";
import { olderSites as profiles } from "./editor-catalog.mjs";
import { differences, geometry } from "./editor-geometry.mjs";

const prior = "http://127.0.0.1:3489";
const run = process.env.QA_RUN || "compatibility";
assert.match(run, /^[a-z0-9-]{1,40}$/);
assert.notEqual(base, prior);
const requested = process.argv.slice(2).map(Number);

// A translated service credit may naturally wrap the last flex row.
// Verify the actual links, icon, text and bounds. If that row's height
// changed, measure a detached copy with the old wording to prove that
// only the new credit caused it. Keep all other geometry checks intact.
async function comparePublication(old, now) {
  const [a, b] = await Promise.all([geometry(old), geometry(now)]);
  const read = (page) =>
    page.locator(".fo-footer").evaluate((footer) => ({
      name: footer.querySelector("strong").textContent,
      links: [...footer.querySelectorAll("a")].map((link) => [
        link.getAttribute("href").replace(location.origin, ""),
        link.getAttribute("target"),
        link.getAttribute("rel"),
        link.getAttribute("aria-label"),
      ]),
      label: footer.querySelector("div a").textContent.trim(),
    }));
  const [before, after] = await Promise.all([read(old), read(now)]);
  assert.deepEqual(after, { ...before, label: "Made with IsMyPage" });
  const index = a.findIndex((e) => e.asset === "fo-footer");
  assert.ok(index >= 0 && b[index]?.asset === "fo-footer");
  const heightChange = b[index].layout[3] - a[index].layout[3];
  const probe = await now.locator(".fo-footer").evaluate(
    (el, [change, label]) => {
      const credit = el.querySelector(".fo-credit");
      const rect = credit.getBoundingClientRect();
      const bounds = el.getBoundingClientRect();
      const visible =
        credit.lang === "en" &&
        credit.querySelector("use").getBBox().width > 0 &&
        rect.width > 80 &&
        rect.left >= bounds.left - 1 &&
        rect.right <= bounds.right + 1 &&
        rect.top >= bounds.top - 1 &&
        rect.bottom <= bounds.bottom + 1;
      if (!change) return { visible };
      const probe = el.cloneNode(true);
      probe.setAttribute("aria-hidden", "true");
      probe.style.visibility = "hidden";
      probe.querySelector(".fo-credit").replaceWith(label);
      el.after(probe);
      try {
        return { visible, originalHeight: Math.round(probe.getBoundingClientRect().height) };
      } finally {
        probe.remove();
      }
    },
    [heightChange, before.label],
  );
  assert.ok(probe.visible, "service credit must be visible");
  if (heightChange) {
    assert.equal(probe.originalHeight, a[index].layout[3], "unexpected change to original footer height");
    b[index].layout[3] = probe.originalHeight;
  }
  return { count: a.length, issues: differences(a, b), creditHeightChange: heightChange };
}

// Use the old version's API to write the old schema, including approvals,
// user-owned media and a public record. No field is synthesized in Firestore.
async function existing(user, profile) {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key",
    {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...user, returnSecureToken: true }),
    },
  );
  assert.equal(response.status, 200, "local signup");
  const auth = await response.json();
  async function post(path, body) {
    const r = await fetch(prior + path, {
      method: "POST",
      redirect: "error",
      headers: { Origin: prior, Authorization: "Bearer " + auth.idToken, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(80000),
    });
    assert.equal(r.status, 200, "previous app " + path + " status " + r.status);
    return r.json();
  }
  await post("/api/session", { version: catalog.POLICY, terms: true, privacy: true, age14: true });
  const first = await post("/api/site/start", {
    exampleSlug: profile.slug,
    revision: 0,
    guided: true,
    ...(profile.specialty && {
      identity: {
        name: profile.slug === "cafe" ? "새벽 찻집" : "우리 체육관",
        specialty: profile.specialty,
        tagline: "처음 공개했던 문장입니다.",
        preferences: {
          template: profile.specialty,
          about: "토요일에도 문을 엽니다.",
          hours: "오전 9시부터 오후 6시까지",
          offers: [
            {
              id: crypto.randomUUID(),
              title: "주말 체험",
              meta: "문의 후 예약",
              description: "처음 오실 때는 미리 알려주세요.",
            },
          ],
        },
      },
    }),
  });
  assert.equal(first.ownerId, auth.localId);
  if (profile.specialty) {
    assert.ok(first.draft.textCover && !first.draft.hero);
    assert.equal(first.draft.services[0].title, "주말 체험");
  } else assert.ok(first.draft.hero);
  assert.equal(first.guide, undefined);
  assert.equal(first.exampleOrigin?.baseline, undefined);
  const content = {
    ...first.draft,
    phone: "",
    kakao: "",
    links: [],
    address: "",
    tagline: "처음 공개했던 문장입니다.",
  };
  if (profile.mode === "tabs") {
    content.navigation = { ...content.navigation, mode: "tabs" };
  }
  const slug = "old" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  return post("/api/site/publish", {
    revision: first.revision,
    content,
    slug,
    trial: catalog.POLICY,
    rights: catalog.CONTENT_POLICY,
  });
}
async function check(index) {
  const profile = profiles[index];
  const user = identity();
  const visitor = await browser.newContext({
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  visitor.setDefaultTimeout(18000);
  await visitor.route("**/*", (r) =>
    [base, prior].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
  );
  const errors = [];
  visitor.on("page", (p) => p.on("pageerror", (e) => errors.push(e.name)));
  visitor.on("response", (res) => {
    if (res.request().resourceType() === "image" && res.status() >= 400)
      errors.push("image HTTP " + res.status() + " on port " + new URL(res.url()).port);
  });
  const editor = await contextAt(sizes[index % sizes.length]);
  const p = await editor.newPage();
  p.on("pageerror", (e) => errors.push(e.name));
  const results = [];
  const tabs = [];
  let passed = false;
  try {
    const before = await existing(user, profile);
    assert.equal(before.status, "published");
    const ref = db.doc("publicSites/" + before.slug);
    const live = (await ref.get()).data();
    assert.equal(live.ownerId, before.ownerId);
    assert.deepEqual(live.content, before.published);
    const old = await visitor.newPage();
    const now = await visitor.newPage();
    await Promise.all([old.goto(prior + "/" + before.slug), now.goto(base + "/" + before.slug)]);
    await Promise.all([old.locator(".business-site").waitFor(), now.locator(".business-site").waitFor()]);
    // Compare destinations as well as layout and copy. A path used only
    // by the editor's miniature must not leak into the visitor's links.
    const actions = (page) =>
      page.locator(".pc-more > *").evaluateAll((nodes) =>
        nodes.map((node) => ({
          tag: node.tagName,
          label: node.textContent.trim(),
          href: node.getAttribute("href"),
          target: node.getAttribute("target"),
          rel: node.getAttribute("rel"),
          field: node.getAttribute("data-path"),
        })),
      );
    assert.deepEqual(await actions(now), await actions(old), "cover links");
    for (const [width, height] of sizes) {
      await Promise.all([old, now].map((page) => page.setViewportSize({ width, height })));
      const { count, issues, creditHeightChange } = await comparePublication(old, now);
      results.push({ width, count, issues, creditHeightChange });
      if (issues.length)
        console.log(
          "DIFF",
          profile.slug,
          profile.mode,
          width,
          issues.length,
          JSON.stringify(issues.slice(0, 3)),
        );
      await assertLayout(now, "existing " + width);
    }
    if (profile.mode === "tabs") {
      for (const id of catalog.menuSections(live.content)) {
        const part = '[data-part="' + id + '"]';
        for (const page of [old, now]) {
          const header = page.locator(".fo-header");
          if (await header.locator(".fo-toggle").isVisible()) await header.locator(".fo-toggle").click();
          await header.locator('nav a[href$="#' + id + '"]').click();
          await page.locator(part).waitFor();
        }
        const { count, issues, creditHeightChange } = await comparePublication(old, now);
        assert.deepEqual(issues, [], "old tab " + id);
        tabs.push({ id, count, creditHeightChange });
      }
    }
    await p.goto("/dashboard/editor");
    await authenticate(p, user, false);
    await step(p, "hero");
    const opened = await saved(p, before.ownerId);
    assert.equal(opened.revision, before.revision);
    assert.deepEqual(opened.draft, before.draft);
    assert.deepEqual(opened.published, before.published);
    await p.locator(".work-bar .button").click();
    assert.equal(await p.locator(".work-canvas .fo-page[data-tabs=true]").count(), 0);
    await p.locator(".work-canvas [data-part=contact]").waitFor();
    await p.locator(".work-bar .button").click();
    await go(p, "hero");
    const tagline = "비공개 초안에서 한 줄만 고쳤어요.";
    await field(p, "tagline", tagline);
    await go(p, "about");
    const changed = await saved(p, before.ownerId, "about");
    const expected = { ...catalog.onePage(before.draft), tagline };
    assert.equal(expected.navigation?.mode ?? "scroll", "scroll");
    assert.deepEqual(catalog.menuSections(expected), catalog.menuSections(before.draft));
    assert.deepEqual(changed.draft, expected);
    assert.deepEqual(changed.published, before.published);
    assert.equal(changed.slug, before.slug);
    assert.equal(changed.accessUntil, before.accessUntil);
    await p.reload();
    await step(p, "about");
    assert.deepEqual((await saved(p, before.ownerId, "about")).draft, changed.draft);
    await now.reload();
    await now.locator(".business-site").waitFor();
    const text = await now.locator(".business-site").textContent();
    assert.ok(text.includes(before.draft.tagline) && !text.includes(tagline));
    assert.deepEqual((await ref.get()).data(), live);
    assert.deepEqual(errors, []);
    assert.ok(
      results.every((r) => r.issues.length === 0),
      "visual difference",
    );
    passed = true;
    console.log(
      "PASS existing publication",
      index,
      profile.slug,
      profile.mode,
      results.length,
      results.reduce((n, e) => n + e.count, 0),
    );
  } catch (e) {
    process.exitCode = 1;
    console.error(
      "FAIL existing publication",
      index,
      profile.slug,
      e.message.split("\n")[0].slice(0, 120),
      e.stack
        .split("\n")
        .filter((line) => line.includes("editor-compatibility"))
        .map((line) => line.split("mjs:")[1]?.split(")")[0]),
    );
    await capture(p, run + "-" + index).catch(() => {});
  } finally {
    await Promise.all([visitor.close(), editor.close()]);
    await cleanup(user);
    await appendFile(
      out + "/" + run + ".jsonl",
      JSON.stringify({ index, profile, results, tabs, passed, cleaned: true }) + "\n",
    );
  }
}
try {
  for (const index of requested.length ? requested : profiles.keys()) await check(index);
} finally {
  await closeQA();
}
