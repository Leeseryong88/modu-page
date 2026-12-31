// Follow-up flows which are NOT counted in the independent creation total.
import assert from "node:assert/strict";
import { login } from "./session.mjs";
import {
  auth,
  begin,
  compareSource,
  cleanup,
  closeQA,
  contextAt,
  db,
  identity,
  base,
  photos,
  authenticate,
} from "./editor-fixtures.mjs";
import {
  openMap,
  closeReview,
  exampleDetails,
  restoreSlide,
  closeMap,
  labelTools,
  inspector,
  assertLayout,
  capture,
  field,
  go,
  publish,
  review,
  saved,
  step,
  upload,
} from "./editor-actions.mjs";

const run = process.env.QA_RUN || "safety";
assert.match(run, /^[a-z0-9-]{1,40}$/);

async function previous(p, user) {
  const first = await begin(p, { kind: "example", slug: "moving" }, user);
  const uid = first.ownerId;
  const home = "해오름 운송";
  await go(p, "menu");
  await field(p, "name", home);
  await go(p, "review");
  assert.ok(await p.locator(".gs-bottom .gs-next").isDisabled(), "unconfirmed publication");
  await exampleDetails(p);
  await p.getByRole("button", { name: "예시 연락처만 지우기" }).click();
  await review(p);
  const { site, live } = await publish(p, uid);
  assert.ok(!live.content.phone && !live.content.kakao);
  console.log("Published a reviewed local trial without sample destinations");
  await p.goto("/" + site.slug);
  await p.locator(".business-site").waitFor();
  assert.ok((await p.locator(".business-site").textContent()).includes(home));
  assert.equal(await p.locator('a[href^="tel:"],a[href*="pf.kakao.com/example"]').count(), 0);
  await assertLayout(p, "local publication");
  async function startOther() {
    await p.goto("/examples/florist");
    await p.locator(".example-use").click();
    await p.getByRole("button", { name: "기존 초안과 비교", exact: true }).click();
    await p.getByRole("button", { name: "새 예시 보기", exact: true }).waitFor();
    const current = p.locator(".site-example-dialog-body .business-site");
    assert.ok((await current.textContent()).includes(home), "current site before replace");
    await p.getByRole("button", { name: "새 예시 보기", exact: true }).click();
    assert.ok(!(await current.textContent()).includes(home));
    const stored = (await db.doc("sites/" + uid).get()).data();
    assert.deepEqual(stored.draft, site.draft);
  }
  await startOther();
  await p.getByRole("button", { name: "기존 초안 유지", exact: true }).click();
  await p.locator(".work-canvas").waitFor();
  await saved(p, uid);
  await startOther();
  await p.getByRole("button", { name: "새로 시작", exact: true }).click();
  await p.locator(".ts-confirm").waitFor();
  await p.getByRole("button", { name: "돌아가기", exact: true }).click();
  assert.deepEqual((await db.doc("sites/" + uid).get()).data().draft, site.draft);
  await p.getByRole("button", { name: "새로 시작", exact: true }).click();
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start"),
    p.getByRole("button", { name: "기존 초안 보관 후 시작" }).click(),
  ]);
  assert.equal(response.status(), 200);
  const replacement = await response.json();
  await step(p, "hero");
  assert.equal(replacement.exampleOrigin.slug, "florist");
  assert.equal(replacement.slug, site.slug);
  assert.deepEqual(replacement.published, site.published);
  assert.deepEqual((await db.doc("publicSites/" + site.slug).get()).data(), live);
  assert.ok(await p.getByRole("button", { name: "실행 취소", exact: true }).isDisabled());
  await go(p, "review");
  await saved(p, uid);
  await closeReview(p);
  await saved(p, uid);
  await p.goto("/dashboard");
  await p.getByRole("button", { name: "이전 버전 관리" }).click();
  await p.locator(".version-list button").first().click();
  await p.getByRole("button", { name: "이 버전으로 초안 복원" }).click();
  await p.getByRole("button", { name: "초안 복원하기", exact: true }).click();
  await p.locator(".version-dialog").waitFor({ state: "detached" });
  const restored = (await db.doc("sites/" + uid).get()).data();
  assert.deepEqual(restored.draft, site.draft);
  assert.deepEqual(restored.exampleOrigin, site.exampleOrigin);
  assert.deepEqual((await db.doc("publicSites/" + site.slug).get()).data(), live);
  assert.equal(restored.slug, site.slug);
  assert.equal(restored.guide.current, "review");
}

async function conflict(p, user) {
  const original = await begin(p, { kind: "example", slug: "cafe" }, user);
  const { ownerId } = original;
  await go(p, "hero");
  await saved(p, ownerId, "hero");
  const stale = await p.context().newPage();
  await stale.goto("/dashboard/editor");
  await step(stale, "hero");
  await field(p, "tagline", "첫 창에서 저장한 문구");
  const winner = await saved(p, ownerId);
  const [result] = await Promise.all([
    stale.waitForResponse((r) => r.url() === base + "/api/site" && r.request().method() === "PUT"),
    field(stale, "tagline", "이전 버전에서 작성한 문구"),
  ]);
  assert.equal(result.status(), 409);
  await stale.locator(".editor-errors").getByText("최신 초안 열기").waitFor();
  assert.equal(
    await stale
      .locator(".editor-errors")
      .getByText(/내려받|다운로드/)
      .count(),
    0,
  );
  assert.deepEqual((await db.doc("sites/" + ownerId).get()).data(), winner);
  stale.once("dialog", (d) => d.accept());
  await Promise.all([
    stale.waitForEvent("domcontentloaded"),
    stale.locator(".editor-errors").getByText("최신 초안 열기").click(),
  ]);
  await step(stale, "hero");
  assert.equal(await stale.locator(".recovery-dialog").count(), 0);
  await inspector(stale);
  assert.equal(
    await stale.locator('.sidebar-body [data-field="tagline"]').inputValue(),
    winner.draft.tagline,
  );
  await stale.close();
}

async function reconnect(p, user) {
  const { ownerId } = await begin(p, { kind: "example", slug: "workshop" }, user);
  await go(p, "about");
  await saved(p, ownerId, "about");
  const ctx = p.context();
  await ctx.setOffline(true);
  const first = "연결이 잠시 끊겨도 담아 둘 이야기";
  await field(p, "about", first);
  await p.locator('.studio-save[aria-label*="오프라인"]').waitFor({ state: "attached" });
  await ctx.setOffline(false);
  assert.equal((await saved(p, ownerId)).draft.about, first);
  await p.route(
    "**/api/site",
    (r) =>
      r.request().method() === "PUT"
        ? r.fulfill({ status: 503, json: { error: "연결 시험" } })
        : r.continue(),
    { times: 1 },
  );
  await field(p, "about", "저장 요청 재시도");
  await p.locator(".editor-errors").getByText("다시 시도").click();
  assert.equal((await saved(p, ownerId)).draft.about, "저장 요청 재시도");
  await ctx.setOffline(true);
  const pending = "창을 닫은 뒤에 이어 쓰는 문장";
  await field(p, "about", pending);
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("modu:pending:")));
  // A new browser context only inherits persistent storage, never sessionStorage.
  const state = await ctx.storageState({ indexedDB: true });
  await p.close();
  const resumed = await contextAt([375, 812], state);
  try {
    const again = await resumed.newPage();
    await again.goto("/dashboard/editor");
    await again.locator(".recovery-dialog").getByText("이어서 편집하기").click();
    await step(again, "about");
    await inspector(again);
    assert.equal(await again.locator('.sidebar-body [data-field="about"]').inputValue(), pending);
    assert.equal((await saved(again, ownerId)).draft.about, pending);
    await again.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("modu:pending:")));
    await again.reload();
    await step(again, "about");
    assert.equal(await again.locator(".recovery-dialog").count(), 0);
  } finally {
    await resumed.close();
  }
}

async function anonymous(p) {
  const result = await p.request.post(base + "/api/site/start", {
    headers: { Origin: base },
    data: { template: { kind: "example", slug: "chef" }, revision: 0 },
  });
  assert.equal(result.status(), 401);
  await p.goto("/examples");
  await p.locator(".gx-grid").waitFor();
  assert.equal(await p.locator('[data-guide="industry"]').count(), 0);
  await p.locator('[data-example="chef"] [data-guide="example"]').click();
  await p.waitForURL((url) => url.pathname === "/login");
  assert.equal(await p.locator(".cg-picker,.work-canvas").count(), 0);
  assert.ok(!(await p.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith("modu:")))));
}

async function accounts(p, user) {
  const first = await begin(p, { kind: "example", slug: "cafe" }, user);
  const other = identity();
  const ctx = await contextAt([375, 812]);
  try {
    const b = await ctx.newPage();
    await b.goto("/login?next=%2Fdashboard%2Feditor");
    await authenticate(b, other);
    await b.locator(".ts-start").waitFor();
    assert.equal(await b.locator(".work-canvas").count(), 0);
    const response = await ctx.request.get(base + "/api/media/" + first.ownerId + "/" + first.draft.hero.id);
    assert.ok([403, 404].includes(response.status()), "other account media should be private");
    const own = (await db.doc("sites/" + first.ownerId).get()).data();
    assert.deepEqual(own, first);
  } finally {
    await ctx.close();
    await cleanup(other);
  }
}

async function replacePhotos(p, user) {
  const { ownerId, draft } = await begin(p, { kind: "example", slug: "cafe" }, user);
  await go(p, "hero");
  const hero = p.locator('.sidebar-body [data-placement="hero"]');
  await hero.click();
  await p.route("**/api/media/upload", (r) => r.abort(), { times: 1 });
  await p.locator(".library-upload input[type=file]").setInputFiles(photos[7]);
  await p.locator(".library-errors").waitFor();
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/media/upload"),
    p.locator(".sidebar-body").getByRole("button", { name: /다시/ }).first().click(),
  ]);
  assert.equal(response.status(), 200);
  await inspector(p);
  await hero.waitFor();
  await saved(p, ownerId);
  await go(p, "projects");
  await p.locator(".content-panel button.cp-add").click();
  const group = photos.slice(2, 6);
  await p.locator(".library-upload input[type=file]").setInputFiles(group);
  await p.locator(".upload-progress").waitFor({ state: "detached" });
  await go(p, "projects");
  await p.waitForFunction(
    (n) => document.querySelectorAll(".sidebar-body .cp-row").length === n,
    draft.projects.length + group.length,
  );
  const next = await saved(p, ownerId);
  assert.equal(next.draft.projects.length, draft.projects.length + group.length);
  assert.deepEqual(next.draft.projects.slice(0, draft.projects.length), draft.projects);
  const old = next.draft.projects[0];
  const first = p.locator(".content-panel .cp-row").first();
  await first.locator("summary").click();
  await first.getByRole("button", { name: /아래로/ }).click();
  const moved = await saved(p, ownerId);
  assert.equal(moved.draft.projects[1].id, old.id);
  await p.locator('.work-history [aria-label="실행 취소"]').click();
  assert.deepEqual((await saved(p, ownerId)).draft.projects, next.draft.projects);
  await p.locator('.work-history [aria-label="다시 실행"]').click();
  assert.deepEqual((await saved(p, ownerId)).draft.projects, moved.draft.projects);
  await go(p, "hero");
  await upload(p, hero, 78);
  assert.deepEqual((await saved(p, ownerId)).draft.projects, moved.draft.projects);
}

async function direct(p, user) {
  const { ownerId, draft } = await begin(p, { kind: "example", slug: "cafe" }, user);
  await (await openMap(p)).locator('[data-region="hero"]').click();
  await step(p, "hero");
  const title = p.locator('.work-canvas [data-part="hero"] [data-path="heroTitle"]');
  await title.click();
  const editor = p.locator(".canvas-writing textarea");
  await editor.fill("정오의 커피와 빵");
  await editor.press("Enter");
  assert.equal(await title.textContent(), "정오의 커피와 빵");
  const originalName = await saved(p, ownerId);
  assert.equal(originalName.draft.name, draft.name);
  assert.equal(originalName.draft.heroTitle, "정오의 커피와 빵");
  await title.click();
  await editor.fill("취소할 문구");
  await p.locator(".writing-tools").getByRole("button", { name: "방금 쓴 문구 취소" }).click();
  assert.equal(await title.textContent(), "정오의 커피와 빵");
  await p.locator('.work-canvas [data-path="actions.0.label"]').click();
  const button = p.locator('.sidebar-body [data-field="actions.0.label"]');
  await button.waitFor();
  await button.fill("사진 둘러보기");
  await p.locator('.sidebar-body [data-field="actions.0.target"]').selectOption("projects");
  assert.equal((await saved(p, ownerId)).draft.actions[0].target, "projects");
  await go(p, "menu");
  const header = p.locator(".work-canvas .fo-header");
  if (await header.locator(".fo-toggle").isVisible()) await header.locator(".fo-toggle").click();
  await header.locator('[data-menu="services"]').click();
  await step(p, "menu");
  await p.waitForFunction(() => document.activeElement?.dataset.menuInput === "services");
  await field(p, "menu.services", "드립 커피");
  await field(p, "name", "한낮의 로스터리");
  await go(p, "hero");
  assert.equal(await title.textContent(), "정오의 커피와 빵");
  await go(p, "services");
  await go(p, "hero");
  await go(p, "services");
  const completed = await saved(p, ownerId, "services");
  assert.equal(completed.guide.mode, "free");
  assert.equal(await p.locator(".mode-slider,.gs-toggle,.gs-skip,.gm-mode").count(), 0);
  assert.ok((await (await openMap(p)).locator(".go-sheet").textContent()).includes("정오의 커피와 빵"));
  await closeMap(p);
  await saved(p, ownerId);
}

async function pages(p, user) {
  const { ownerId, draft } = await begin(p, { kind: "example", slug: "cafe" }, user);
  await go(p, "menu");
  const label = await labelTools(p, "about");
  const header = p.locator(".work-canvas .fo-header");
  const about = header.locator('[data-menu="about"]');
  await label.locator(".strip-visibility").click();
  assert.equal(await about.count(), 0);
  await label.locator(".strip-done").click();
  await (await openMap(p)).locator('[data-label="about"] .strip-grip').press("Alt+ArrowUp");
  await go(p, "about", false);
  await p.locator(".work-bar .button").click();
  const sections = p.locator(".work-canvas [data-part]");
  assert.equal(await header.count(), 1);
  assert.equal(await about.count(), 0);
  const expected = ["hero", "services", "about", "projects", "contact"];
  assert.deepEqual(await sections.evaluateAll((rows) => rows.map((s) => s.dataset.part)), expected);
  for (const id of ["projects", "services", "contact"]) {
    await header.locator('[data-menu="' + id + '"]').click();
    assert.ok(await p.locator('.work-canvas [data-part="about"]').isVisible());
    assert.equal(await p.locator(".work-canvas [data-tabs=true]").count(), 0);
  }
  await p.locator(".work-bar .button").click();
  await step(p, "about");
  const doc = await saved(p, ownerId);
  assert.equal(doc.draft.navigation.mode, "scroll");
  assert.ok(doc.draft.navigation.menuHidden.includes("about"));
  assert.equal(doc.draft.about, draft.about);
  assert.deepEqual(doc.draft.projects, draft.projects);
  await go(p, "menu");
  await (await labelTools(p, "about")).locator(".strip-visibility").click();
  await about.waitFor();
  const result = await saved(p, ownerId);
  assert.ok(!result.draft.navigation.menuHidden.includes("about"));
  assert.deepEqual(result.draft.projects, draft.projects);
}

// Simulate the prior release of the client. A legacy record must open
// without a write on open. The current slide should persist after editing.
async function legacy(p, user) {
  await p.goto("/examples/workshop");
  await p.locator(".example-use").click();
  await p.route(
    "**/api/site/start",
    (r) =>
      r.continue({
        postData: JSON.stringify({ revision: 0, exampleSlug: "workshop" }),
      }),
    { times: 1 },
  );
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start"),
    authenticate(p, user),
  ]);
  assert.equal(response.status(), 200);
  const site = await response.json();
  assert.equal(site.guide, undefined);
  assert.equal(site.exampleOrigin?.baseline, undefined);
  await p.locator(".studio:not([data-guided]) .work-canvas").waitFor();
  await p.reload();
  await p.locator(".studio:not([data-guided]) .work-canvas").waitFor();
  assert.deepEqual((await saved(p, site.ownerId)).draft, site.draft);
  await step(p, "hero");
  await go(p, "hero");
  const tagline = "기존 공방의 새 문구";
  await field(p, "tagline", tagline);
  await go(p, "about");
  const changed = await saved(p, site.ownerId, "about");
  assert.deepEqual(changed.draft, { ...site.draft, tagline });
  await p.reload();
  await step(p, "about");
  await p.locator(".studio:not([data-guided])").waitFor();
  assert.deepEqual((await saved(p, site.ownerId)).draft, changed.draft);
}

async function required(p, user) {
  const { ownerId, draft } = await begin(p, { kind: "example", slug: "cafe" }, user);
  await go(p, "hero");
  await field(p, "tagline", "  ");
  await p.locator('.work-canvas [data-path="actions.0.label"]').click();
  await p.locator('.sidebar-body [data-field="actions.0.label"]').waitFor();
  await p.locator('.sidebar-body [data-field="actions.0.target"]').selectOption("about");
  await go(p, "about");
  await field(p, "about", "");
  await go(p, "review");
  const buttons = p.locator(".gs-suggestions button");
  await p.locator(".gs-suggestions summary").click();
  assert.equal(await buttons.count(), 2);
  await buttons.filter({ hasText: "한 줄 소개" }).click();
  await step(p, "hero");
  await p.waitForFunction(() => document.activeElement.dataset.field === "tagline");
  await field(p, "tagline", draft.tagline + " 오늘의 소식");
  await go(p, "review");
  await p.locator(".gs-suggestions summary").click();
  await buttons.filter({ hasText: "버튼" }).click();
  await step(p, "hero");
  await p.waitForFunction(() => document.activeElement.dataset.field === "actions.0.target");
  await p.locator('.sidebar-body [data-field="actions.0.target"]').selectOption("services");
  await go(p, "review");
  assert.equal(await buttons.count(), 0);
  await saved(p, ownerId);
  await p.reload();
  await step(p, "review");
  await go(p, "about");
  assert.equal(await p.locator('.sidebar-body [data-field="about"]').inputValue(), "");
  await field(p, "about", draft.about);
  const next = await saved(p, ownerId);
  assert.deepEqual(next.draft.projects, draft.projects);
  assert.equal(next.draft.about, draft.about);
}

async function noPhotos(p, user) {
  const first = await begin(p, { kind: "example", slug: "workshop" }, user);
  const uid = first.ownerId;
  await inspector(p);
  await p.getByRole("button", { name: "대표 사진 삭제", exact: true }).click();
  assert.equal((await saved(p, uid, "hero")).draft.hero, null);
  await go(p, "menu");
  await field(p, "name", "바다를 보는 영어 교실");
  await go(p, "hero");
  await go(p, "about");
  await field(p, "about", "함께 떠나는 영어 이야기");
  await go(p, "contact");
  await field(p, "email", "class@example.test");
  await field(p, "hours", "매일 오전 열 시부터");
  await field(p, "businessInfo", "수업 운영 팀");
  await p.locator(".work-bar .button").click();
  const site = p.locator(".work-canvas .business-site");
  await site.getByText("수업 운영 팀", { exact: true }).waitFor();
  await site.getByText("class@example.test", { exact: true }).click();
  const dialog = p.getByRole("dialog").filter({ hasText: "mailto:class@example.test" });
  await dialog.waitFor();
  assert.equal(await p.locator("a[href^='mailto:']").count(), 0);
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await p.locator(".work-bar .button").click();
  await go(p, "review");
  const doc = await saved(p, uid, "review");
  assert.equal(doc.draft.hero, null);
  assert.equal(doc.guide.mode, "free");
  assert.equal(doc.draft.businessInfo, "수업 운영 팀");
  assert.equal(doc.draft.email, "class@example.test");
  assert.equal(doc.draft.coverArt, first.draft.coverArt);
  assert.deepEqual(doc.draft.projects, first.draft.projects);
}

async function competingStart(p, user) {
  await p.goto("/dashboard/editor");
  await authenticate(p, user);
  await p.locator(".ts-grid").waitFor();
  await p.goto("/examples/cafe");
  const hold = Promise.withResolvers();
  const other = await p.context().newPage();
  const endpoint = base + "/api/site/start";
  const calls = [];
  p.on("request", (req) => {
    if (req.url() === endpoint) calls.push(req.postDataJSON());
  });
  try {
    await p.route(
      endpoint,
      async (r) => {
        await hold.promise;
        await r.continue();
      },
      { times: 1 },
    );
    await Promise.all([p.waitForRequest(endpoint), p.locator(".example-use").click()]);
    await p.locator(".ts-opening [role=status]").waitFor();
    await other.goto("/examples/diver");
    await other.locator(".example-use").click();
    await step(other, "hero");
    const { uid } = await auth.getUserByEmail(user.email);
    const winner = await saved(other, uid, "hero");
    assert.equal(winner.exampleOrigin.slug, "diver");
    const request = p.waitForResponse(endpoint);
    hold.resolve();
    assert.equal((await request).status(), 409);
    await p.locator(".ts-opening [role=alert]").filter({ hasText: "다른 창" }).waitFor();
    assert.equal(await p.getByText("다시 시도", { exact: true }).count(), 0);
    await p.getByRole("button", { name: "저장된 초안 확인" }).click();
    await step(p, "hero");
    assert.deepEqual(calls, [
      { revision: 0, replaceDraft: false, template: { kind: "example", slug: "cafe" } },
    ]);
    assert.deepEqual(await saved(p, uid, "hero"), winner);
  } finally {
    hold.resolve();
    await other.close();
  }
}

async function interruptedStart(p, user) {
  await p.goto("/examples/moving");
  await p.locator(".example-use").click();
  let calls = 0;
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/start") calls++;
  });
  // The server committed successfully. Only the response was lost.
  let created;
  await p.route(
    "**/api/site/start",
    async (r) => {
      const response = await r.fetch();
      assert.equal(response.status(), 200);
      created = await response.json();
      await r.abort("connectionreset");
    },
    { times: 1 },
  );
  await authenticate(p, user);
  await step(p, "hero");
  assert.equal(calls, 1);
  assert.deepEqual(await saved(p, created.ownerId), created);
  assert.equal(created.revision, 1);
}

async function branding(p, user) {
  const first = await begin(p, { kind: "example", slug: "cafe" }, user);
  const { ownerId, draft } = first;
  await go(p, "menu");
  let previousLogo = draft.logo?.id;
  for (const file of [photos[5], photos[8]]) {
    await p.locator(".gm-logo button").first().click();
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/media/upload"),
      p.locator(".library-upload input[type=file]").setInputFiles(file),
    ]);
    assert.equal(response.status(), 200);
    const logo = await response.json();
    await p.locator(".gm-logo img").waitFor();
    const logoDoc = await saved(p, ownerId);
    assert.equal(logoDoc.draft.logo.id, logo.id);
    assert.notEqual(logo.id, previousLogo);
    previousLogo = logo.id;
    assert.equal(logoDoc.draft.logo.crop.fit, "contain");
    assert.equal(logoDoc.guide.current, "menu");
    assert.deepEqual(logoDoc.draft.hero, draft.hero);
  }
  await go(p, "hero");
  await p.locator(".sidebar-body").getByRole("button", { name: "대표 사진 구도 조절" }).click();
  await p.locator(".crop-actions button").last().waitFor();
  await p.getByLabel("사진 확대 비율").fill("1.5");
  await p.getByLabel("사진 좌우 위치").fill("36");
  await p.getByLabel("사진 상하 위치").fill("57");
  await p.locator(".crop-actions").getByText("적용하기").click();
  const style = p
    .locator(".sidebar-body .cp-group")
    .filter({ has: p.locator("select[aria-label='글 정렬']") });
  await style.locator("summary").first().click();
  await style.locator("select").selectOption("center");
  await style.locator("input[type=range]").fill("35");
  const changed = await saved(p, ownerId, "hero");
  assert.equal(changed.draft.hero.id, draft.hero.id);
  assert.deepEqual(changed.draft.hero.crop, { x: 36, y: 57, zoom: 1.5, fit: "cover" });
  assert.equal(changed.draft.heroAlign, "center");
  assert.equal(changed.draft.heroShade, 35);
  assert.deepEqual(changed.draft.projects, draft.projects);
  await p.reload();
  await step(p, "hero");
  const loaded = await saved(p, ownerId);
  assert.deepEqual(loaded.draft, changed.draft);
  await go(p, "menu");
  await p.locator(".gm-logo").getByRole("button", { name: "로고 삭제" }).click();
  assert.equal((await saved(p, ownerId)).draft.logo, null);
  await p.locator('.work-history [aria-label="실행 취소"]').click();
  assert.deepEqual((await saved(p, ownerId)).draft, changed.draft);
}

async function items(p, user) {
  const { ownerId, draft } = await begin(p, { kind: "example", slug: "diver" }, user);
  const panel = p.locator(".sidebar-body");
  const getDraft = async (step) => (await saved(p, ownerId, step)).draft;
  const tools = (i) => panel.locator(".cp-row").nth(i).locator(".cp-actions");
  async function remove(i) {
    let warning;
    p.once("dialog", async (dialog) => {
      warning = dialog.message();
      await dialog.accept();
    });
    await tools(i).locator('[aria-label$="항목 삭제"]').click();
    assert.match(warning, /삭제/);
  }
  await go(p, "services");
  const i = draft.services.length;
  await panel.getByRole("button", { name: "항목 추가" }).click();
  const offer = { title: "주말 동반 강습", meta: "2인 15만원", description: "개인 장비를 준비해 주세요." };
  await field(p, "services." + i + ".title", offer.title, { expectFocus: true });
  await field(p, "services." + i + ".meta", offer.meta);
  await field(p, "services." + i + ".description", offer.description);
  const image = await upload(p, panel.locator(".cp-row").nth(i).locator("[data-placement]"), 9);
  const added = (await getDraft("services")).services;
  assert.deepEqual(added.slice(0, i), draft.services);
  assert.deepEqual(added[i], { ...offer, id: added[i].id, image });
  await field(p, "services." + i + ".meta", "2인 13만원");
  await tools(i).locator('[aria-label$="항목 위로"]').click();
  const moved = (await getDraft("services")).services;
  assert.deepEqual(moved[i - 1], { ...added[i], meta: "2인 13만원" });
  assert.deepEqual(moved[i], draft.services[i - 1]);
  await remove(i - 1);
  assert.deepEqual((await getDraft("services")).services, draft.services);
  await go(p, "reviews");
  const j = draft.reviews.length;
  await panel.getByRole("button", { name: "후기 추가" }).click();
  await field(p, "reviews." + j + ".quote", "부담 없이 시작한 첫 수업이었어요.", { expectFocus: true });
  await field(p, "reviews." + j + ".author", "연습생");
  const reviews = (await getDraft("reviews")).reviews;
  assert.equal(reviews.length, j + 1);
  assert.deepEqual(reviews.slice(0, j), draft.reviews);
  await go(p, "menu");
  const reviewMenu = await labelTools(p, "reviews");
  await reviewMenu.getByRole("button", { name: "삭제", exact: true }).click();
  await reviewMenu.waitFor({ state: "detached" });
  assert.deepEqual((await getDraft("menu")).reviews, reviews);
  assert.equal(await p.locator('.work-canvas [data-menu="reviews"]').count(), 0);
  await restoreSlide(p, "reviews");
  await go(p, "reviews");
  await field(p, "reviews." + j + ".author", "수강생");
  await remove(j);
  assert.deepEqual((await getDraft("reviews")).reviews, draft.reviews);
  await go(p, "schedule");
  await p.locator(".schedule-builder .builder-add").click();
  const form = p.locator(".event-dialog");
  const event = {
    title: "신규 입문반",
    date: "2032-04-20",
    start: "10:00",
    end: "12:00",
    place: "실내 연습장",
    url: "https://example.test/new",
    detail: "기초 이론과 실습을 함께 진행해요.",
  };
  for (const [label, k] of [
    ["일정 이름", "title"],
    ["시작일", "date"],
    ["시작 시각", "start"],
    ["종료 시각", "end"],
    ["장소", "place"],
    ["신청·안내 링크", "url"],
    ["상세 설명", "detail"],
  ])
    await form.getByLabel(label).fill(event[k]);
  await form.locator("button[type=submit]").click();
  await form.waitFor({ state: "detached" });
  const { schedule } = await getDraft("schedule");
  assert.equal(schedule.length, draft.schedule.length + 1);
  const row = schedule.find((r) => r.title === event.title);
  assert.ok(row);
  for (const [k, v] of Object.entries(event)) assert.equal(row[k], v);
  await p.reload();
  await step(p, "schedule");
  await inspector(p);
  await p.locator(".schedule-builder button").filter({ hasText: event.title }).click();
  assert.equal(await form.getByLabel("신청·안내 링크").inputValue(), event.url);
  await form.getByRole("button", { name: "삭제", exact: true }).click();
  await form.getByRole("button", { name: "삭제 확인" }).click();
  await form.waitFor({ state: "detached" });
  const restored = await getDraft("schedule");
  for (const key of ["services", "reviews", "schedule", "projects", "hero"])
    assert.deepEqual(restored[key], draft[key]);
}

async function google(p, user) {
  let calls = 0;
  p.on("request", (r) => {
    if (r.url() === base + "/api/site/start") calls++;
  });
  await p.goto("/examples/trainer");
  await p.locator(".example-use").click();
  assert.equal(calls, 0);
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start", { timeout: 80000 }),
    login(p, "", user.email.split("@")[0]),
  ]);
  assert.equal(response.status(), 200);
  const initial = await response.json();
  assert.equal(calls, 1);
  await compareSource(initial, { kind: "example", slug: "trainer" });
  await step(p, "hero");
  await go(p, "menu");
  await field(p, "name", "동네 운동 모임");
  await go(p, "hero");
  const data = await saved(p, initial.ownerId, "hero");
  assert.deepEqual(data.draft, { ...initial.draft, name: "동네 운동 모임" });
  await p.reload();
  await step(p, "hero");
  assert.deepEqual((await saved(p, initial.ownerId)).draft, data.draft);
}

async function visibility(p, user) {
  const first = await begin(p, { kind: "example", slug: "cafe" }, user);
  await go(p, "menu");
  await field(p, "name", "세 번 만나는 커피집");
  await go(p, "review");
  await review(p);
  const { site, live } = await publish(p, first.ownerId);
  const path = "/" + site.slug;
  const url = base + path;
  const ref = db.doc("publicSites/" + site.slug);
  const visitor = await contextAt([375, 812]);
  try {
    const v = await visitor.newPage();
    assert.equal((await v.goto(path)).status(), 200);
    await v.locator(".business-site").waitFor();
    const photo = await v
      .locator(".business-site img")
      .first()
      .evaluate((el) => el.src);
    assert.equal(new URL(photo).origin, base);
    assert.equal((await visitor.request.get(photo)).status(), 200);
    await p.goto("/dashboard?view=settings");
    const toggle = p.getByRole("button", { name: "비공개로 전환", exact: true });
    await toggle.click();
    const dlg = p.getByRole("dialog");
    await dlg.getByRole("button", { name: "취소", exact: true }).click();
    await dlg.waitFor({ state: "detached" });
    assert.deepEqual((await ref.get()).data(), live);
    await toggle.click();
    const [off] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site/unpublish"),
      dlg.getByRole("button", { name: "비공개로 전환", exact: true }).click(),
    ]);
    assert.equal(off.status(), 200);
    const hidden = await off.json();
    assert.equal(hidden.status, "private");
    assert.equal(hidden.slug, site.slug);
    assert.deepEqual(hidden.draft, site.draft);
    assert.equal((await ref.get()).exists, false);
    assert.equal((await visitor.request.get(url)).status(), 404);
    assert.equal((await visitor.request.get(photo)).status(), 404);
    await p.getByRole("link", { name: "현재 초안으로 다시 공개" }).click();
    await step(p, "review");
    const back = await saved(p, first.ownerId, "review");
    assert.equal(back.slug, site.slug);
    assert.deepEqual(back.draft, site.draft);
    const dialog = p.locator(".publication-dialog");
    await dialog.waitFor();
    assert.equal(await dialog.locator("#field-slug").inputValue(), site.slug);
    assert.ok(await dialog.locator("#field-slug").isDisabled());
    for (const box of await dialog.locator('input[type="checkbox"]').all()) await box.check();
    const [on] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site/publish"),
      p.locator(".gs-bottom .gs-next").click(),
    ]);
    assert.equal(on.status(), 200);
    await p.locator(".publication-result").waitFor();
    const restored = (await ref.get()).data();
    assert.equal(restored.ownerId, first.ownerId);
    assert.deepEqual(restored.content, live.content);
    assert.equal((await visitor.request.get(url)).status(), 200);
    assert.equal((await visitor.request.get(photo)).status(), 200);
  } finally {
    await visitor.close();
  }
}

const tasks = {
  visibility,
  google,
  items,
  anonymous,
  previous,
  conflict,
  accounts,
  reconnect,
  replacePhotos,
  direct,
  pages,
  legacy,
  required,
  noPhotos,
  interruptedStart,
  competingStart,
  branding,
};
const selected = process.argv.slice(2);
try {
  for (const id of selected.length ? selected : Object.keys(tasks)) {
    const task = tasks[id];
    const user = identity();
    const width = id === "pages" ? 1440 : id === "direct" ? 320 : 390;
    const context = await contextAt([width, width === 320 ? 650 : 880]);
    const p = await context.newPage();
    const exceptions = [];
    p.on("pageerror", (e) => exceptions.push(e.name));
    try {
      await task(p, user);
      assert.deepEqual(exceptions, []);
      console.log("PASS", id);
    } catch (e) {
      process.exitCode = 1;
      console.log(
        "FAIL",
        id,
        (e.message || "").split("\n").slice(0, 6).join("\n").slice(0, 330),
        e.stack
          ?.split("\n")
          .filter((i) => i.includes("studio-qa/"))
          .slice(0, 2),
      );
      await capture(p, run + "-" + id).catch(() => {});
    } finally {
      await context.close();
      await cleanup(user);
      console.log("cleaned", id);
    }
  }
} finally {
  await closeQA();
}
