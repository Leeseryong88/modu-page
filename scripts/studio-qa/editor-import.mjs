// A JSON backup belongs to the owner, but its example data might be from
// another template. Exercise the real download, library check and publish UI.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { begin, catalog, cleanup, closeQA, contextAt, identity } from "./editor-fixtures.mjs";
import { assertLayout, capture, field, go, publish, review, saved, step } from "./editor-actions.mjs";

const label = process.env.QA_RUN || "import";
assert.match(label, /^[a-z0-9-]{1,40}$/);
const sources = [
  [{ kind: "example", slug: "moving" }, [320, 640]],
  [{ kind: "example", slug: "trainer" }, [1440, 900]],
  [{ kind: "industry", title: "미용실", specialty: "" }, [1024, 768]],
  [{ kind: "industry", title: "영어학원", specialty: "" }, [375, 812]],
  [{ kind: "example", slug: "moving" }, [390, 844], true],
];
async function check(p, user, source, legacy) {
  const { ownerId } = await begin(p, source, user);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const email = "owner@example.test";
  await go(p, "contact");
  await field(p, "email", email);
  const original = (await saved(p, ownerId, "contact")).draft;
  await p.goto("/examples/cafe");
  await p.locator(".example-use").click();
  await button("새로 시작").click();
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    button("지금 저장된 초안 파일 내려받기").click(),
  ]);
  const buffer = await readFile(await download.path());
  await download.delete();
  assert.deepEqual(JSON.parse(buffer.toString()).content, original);
  if (legacy) {
    // The prior client could create a plain draft with no template metadata.
    await p.route(
      "**/api/site/start",
      (r) =>
        r.continue({
          postData: JSON.stringify({
            revision: r.request().postDataJSON().revision,
            replaceDraft: true,
            exampleSlug: null,
          }),
        }),
      { times: 1 },
    );
  }
  await button("기존 초안 보관 후 시작").click();
  if (legacy) await p.locator(".studio:not([data-guided]) .work-canvas").waitFor();
  else await step(p, "overview");
  const target = await saved(p, ownerId);
  if (legacy) {
    assert.equal(target.guide, undefined);
    assert.equal(target.exampleOrigin, undefined);
  } else await p.locator(".gs-free:visible,.gs-toggle:visible").first().click();
  if (!(await p.locator(".draft-files-trigger").isVisible())) await p.locator(".sidebar-tabs").getByRole("button", { name: "사진",exact:true }).click();
  await p.locator(".draft-files-trigger").click();
  await saved(p, ownerId);
  await p
    .locator(".draft-files input[type=file]")
    .setInputFiles({ name: "modu-draft.json", mimeType: "application/json", buffer });
  await button("이 초안으로 복원").waitFor();
  await assertLayout(p, "file dialog");
  await button("이 초안으로 복원").click();
  const imported = await saved(p, ownerId);
  assert.equal(imported.published, null);
  assert.equal(imported.draft.name, original.name);
  assert.deepEqual(imported.draft.services, original.services);
  assert.deepEqual(imported.draft.projects, original.projects);
  assert.deepEqual(imported.draft.schedule, original.schedule);
  assert.equal(imported.draft.email, email);
  assert.equal(imported.draft.phone, original.phone);
  assert.deepEqual(imported.draft.reviews, original.reviews);
  assert.deepEqual(imported.exampleOrigin.baseline, legacy ? undefined : target.draft);
  assert.equal(imported.guide?.mode, "free");
  assert.deepEqual(imported.guide.kept, []);
  assert.deepEqual(imported.exampleOrigin.images.sort(), catalog.imageIds(original).sort());
  await p.locator(".gs-toggle").click();
  await go(p, "review");
  await saved(p, ownerId, "review");
  await p.reload();
  await step(p, "review");
  const next = p.locator(".gs-bottom .gs-next");
  assert.ok(await next.isDisabled());
  const items = await p.locator(".gs-check .gs-item").allTextContents();
  const checkText = (text) =>
    assert.ok(
      items.some((t) => t.includes(text)),
      "unreviewed file item missing",
    );
  checkText(original.services[0].title);
  if (original.career?.length) checkText(original.career[0].title);
  if (original.services[0].meta) checkText(original.services[0].meta);
  if (original.phone) checkText(original.phone);
  if (original.kakao) checkText(original.kakao);
  if (original.reviews?.length) checkText(original.reviews[0].quote);
  await review(p);
  if (original.phone || original.reviews?.length) {
    assert.ok(await next.isDisabled(), "unreviewed contact or testimonial must block publication");
    await button(original.phone ? "예시 연락처만 지우기" : "후기 영역 삭제하기").click();
  }
  const { site } = await publish(p, ownerId);
  assert.ok(!site.published.reviews?.length && !site.published.phone && !site.published.kakao);
  assert.equal(site.published.email, email);
  assert.deepEqual(site.published.projects, original.projects);
}
try {
  for (const [source, size, legacy] of sources) {
    const user = identity();
    const context = await contextAt(size);
    const p = await context.newPage();
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.name));
    try {
      await check(p, user, source, legacy);
      assert.deepEqual(errors, []);
      console.log("PASS file review and publication", source.slug || source.title, size[0]);
    } catch (error) {
      process.exitCode = 1;
      console.error(
        "FAIL file import",
        size[0],
        error.message.split("\n")[0].slice(0, 120),
        error.stack
          .split("\n")
          .filter((line) => line.includes("editor-import"))
          .map((line) => line.split("mjs:")[1]?.split(")")[0]),
      );
      await capture(p, label + "-" + size[0]).catch(() => {});
    } finally {
      await context.close();
      await cleanup(user);
    }
  }
} finally {
  await closeQA();
}
