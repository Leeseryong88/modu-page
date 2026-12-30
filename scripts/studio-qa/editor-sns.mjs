import assert from "node:assert/strict";
import { dashboardChecks } from "./editor-dashboard-cases.mjs";
import { publish, review, go, saved, step } from "./editor-actions.mjs";
import { base, db, photos } from "./editor-fixtures.mjs";

await dashboardChecks("sns", async ({ p, tap, button, site, width, current, at, shoot }) => {
  await step(p, "hero");
  let baseline = await saved(p, site.ownerId);
  let publicBefore;
  if (width === 1024) {
    at("publish locally before editing SNS settings");
    await go(p, "review");
    await review(p);
    const published = await publish(p, site.ownerId);
    publicBefore = published.live;
    baseline = published.site;
  }
  const title = "골목의 작은 커피숍과 유리 정원";
  const description = "오전 9시부터 신선한 커피와 직접 구운 빵을 준비합니다.";
  const input = p.locator("#share-title"),
    text = p.locator("#share-description");
  const send = button("공유 설정 저장");
  const preview = p.locator(".share-preview");
  const image = button("공유 이미지 선택");
  const gallery = p.locator(".sns-picker");
  at("open tab");
  await p.goto("/dashboard");
  if (width < 1000) await tap(button("관리 메뉴 열기"));
  const nav = p.locator(width < 1000 ? ".manager-drawer" : ".manager-rail");
  await tap(nav.getByRole("link", { name: "SNS 공유설정" }));
  await input.waitFor();
  assert.equal(new URL(p.url()).searchParams.get("view"), "sharing");
  assert.ok(await send.isDisabled());
  assert.equal((await current()).revision, baseline.revision);
  if (width === 375) {
    at("protect unsaved edits when changing dashboard tab");
    await input.fill("여기에 쓰던 문장");
    await tap(button("관리 메뉴 열기"));
    const home = nav.getByRole("link", { name: "내 사이트", exact: true });
    const prompt = p.waitForEvent("dialog");
    const leave = tap(home);
    await (await prompt).dismiss();
    await leave;
    assert.equal(await input.inputValue(), "여기에 쓰던 문장");
    await p.keyboard.press("Escape");
    await nav.waitFor({ state: "detached" });
    at("reject stale sharing update and then adopt fresh draft");
    const other = await p.context().newPage();
    try {
      await other.goto("/dashboard?view=sharing");
      await other.locator("#share-title").fill("다른 탭의 첫 저장");
      await other.getByRole("button", { name: "공유 설정 저장" }).click();
      await other.getByRole("link", { name: "공개 설정 열기" }).waitFor();
      baseline = await current();
      assert.equal(baseline.draft.sharing.title, "다른 탭의 첫 저장");
      await tap(send);
      const latest = button("최신 초안 불러오기");
      await latest.waitFor();
      assert.deepEqual(await current(), baseline);
      assert.equal(await input.inputValue(), "여기에 쓰던 문장");
      await tap(latest);
      assert.equal(await input.inputValue(), baseline.draft.sharing.title);
    } finally {
      await other.close();
    }
  }
  await input.fill(title);
  await text.fill(description);
  await shoot("inputs", true);
  for (const [name, card] of [
    ["카카오톡", ".share-kakao"],
    ["페이스북", ".share-facebook"],
    ["X", ".share-x"],
    ["검색", ".share-search"],
  ]) {
    await tap(button(name, preview));
    const screen = preview.locator(".share-scene" + card);
    await screen.waitFor();
    assert.ok((await screen.textContent()).includes(title));
    if (name !== "X") assert.ok((await screen.textContent()).includes(description));
  }
  await tap(button("카카오톡", preview));
  await shoot("preview");
  at("select and undo");
  await tap(image);
  const photosInLibrary = gallery.locator(".sns-images button");
  await photosInLibrary.first().waitFor();
  await shoot("photos", true);
  await tap(photosInLibrary.last());
  await tap(button("대표 사진으로 복원"));
  assert.equal((await current()).revision, baseline.revision);
  at("upload, crop, save");
  await tap(image);
  if (width === 390) {
    await p.route(
      "**/api/media/upload",
      (r) => r.fulfill({ status: 503, body: '{"error":"테스트 실패"}', contentType: "application/json" }),
      { times: 1 },
    );
  }
  const uploading = p.waitForResponse((r) => r.url() === base + "/api/media/upload" && r.ok());
  await gallery.locator("input[type=file]").setInputFiles(photos[3]);
  if (width === 390) await tap(button("다시 올리기"));
  const uploaded = await (await uploading).json();
  await gallery.waitFor({ state: "detached" });
  await tap(button("구도 조절"));
  const crop = p.locator(".image-crop-dialog");
  await crop.getByLabel("사진 확대 비율").fill("1.5");
  await tap(button("적용하기", crop));
  await crop.waitFor({ state: "detached" });
  await shoot("cropped");
  if (width === 1440) {
    await p.route(
      "**/api/site",
      async (route) => {
        if (route.request().method() !== "PUT") return route.continue();
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        await route.abort("failed");
      },
      { times: 1 },
    );
  }
  await tap(send);
  await button("공유 설정 저장").waitFor({ state: "detached" });
  await p.getByRole("link", { name: "공개 설정 열기" }).waitFor();
  await shoot("saved", true);
  const next = await current();
  const { sharing, ...body } = next.draft;
  const reference = { ...baseline.draft };
  delete reference.sharing;
  assert.deepEqual(body, reference);
  assert.deepEqual(next.guide, baseline.guide);
  assert.equal(next.revision, baseline.revision + 1);
  assert.equal(next.draftSlug, baseline.draftSlug);
  assert.deepEqual(next.published, baseline.published);
  if (publicBefore) {
    assert.deepEqual((await db.doc("publicSites/" + baseline.slug).get()).data(), publicBefore);
    assert.deepEqual(next.versions, baseline.versions);
    assert.equal(next.slug, baseline.slug);
  }
  assert.equal(sharing.title, title);
  assert.equal(sharing.description, description);
  assert.equal(sharing.image.id, uploaded.id);
  assert.equal(sharing.image.crop.zoom, 1.5);
  if (publicBefore) {
    at("compare current public page with the draft, then update the local share card");
    const publicUrl = base + "/" + baseline.slug;
    const metadata = async () => {
      const response = await p.request.get(publicUrl, {
        headers: { "user-agent": "Kakaotalk-scrap/1.0" },
        maxRedirects: 0,
      });
      assert.equal(response.status(), 200);
      return (await response.text()).split("</head>")[0];
    };
    const tag = 'property="og:title" content="' + title + '"';
    assert.equal((await metadata()).includes(tag), false);
    await tap(p.getByRole("link", { name: "공개 설정 열기" }));
    await p.locator(".publication-dialog .gs-review").waitFor();
    await tap(button("현재 공개본과 비교"));
    const compare = p.locator(".studio-review");
    await compare.getByRole("heading", { name: "공개본과 비교", exact: true }).waitFor();
    assert.equal(await compare.locator(".review-column .business-site").count(), 2);
    assert.equal(await compare.locator(".arrange-options,.finish-list").count(), 0);
    await tap(button("공개 설정으로 돌아가기", compare));
    await compare.waitFor({ state: "detached" });
    await review(p);
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url() === base + "/api/site/publish"),
      tap(p.locator(".gs-bottom .gs-next")),
    ]);
    assert.equal(response.status(), 200);
    await p.locator(".publication-result").waitFor();
    const html = await metadata();
    assert.ok(html.includes(tag));
    assert.ok(html.includes('property="og:description" content="' + description + '"'));
    const jpeg = html.match(/property="og:image" content="([^"]+)"/)?.[1];
    assert.ok(jpeg?.startsWith(publicUrl + "/share/"));
    const file = await p.request.get(jpeg, { maxRedirects: 0 });
    assert.equal(file.status(), 200);
    assert.equal(file.headers()["content-type"], "image/jpeg");
    assert.deepEqual((await current()).published.sharing, sharing);
    await p.goto("/dashboard?view=sharing");
    await input.waitFor();
  }
  at("reload and reset");
  await p.reload();
  await input.waitFor();
  assert.equal(await input.inputValue(), title);
  assert.equal(await text.inputValue(), description);
  assert.ok((await image.locator("img").getAttribute("src")).includes(uploaded.id));
  await tap(button("모두 자동으로 설정"));
  assert.equal(await input.inputValue(), "");
  assert.equal(await text.inputValue(), "");
  assert.equal((await current()).draft.sharing.title, title);
  await tap(send);
  const open = p.getByRole("link", { name: "공개 설정 열기" });
  await open.waitFor();
  const reset = await current();
  assert.deepEqual(reset.draft, reference);
  if (publicBefore) assert.deepEqual(reset.published.sharing, sharing);
  await tap(open);
  await p.locator(".publication-dialog .gs-review").waitFor();
  assert.equal(await p.locator(".publish-sharing,.share-form,.studio-share").count(), 0);
});
