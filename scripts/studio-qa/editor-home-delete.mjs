// Never point these destructive checks at a live site. begin() requires the
// disposable demo project, a newly generated user and an empty account.
import assert from "node:assert/strict";
import { base, begin, bucket, cleanup, closeQA, contextAt, db, identity } from "./editor-fixtures.mjs";
import { go, publish, review, saved, step } from "./editor-actions.mjs";

async function remove(published) {
  const user = identity(),
    size = published ? [1440, 900] : [390, 844];
  const ctx = await contextAt(size),
    page = await ctx.newPage();
  const tap = (loc) => (published ? loc.click() : loc.tap());
  const confirm = page.locator(".home-delete-dialog");
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  let site;
  try {
    site = await begin(page, { kind: "example", slug: "diver" }, user);
    if (published) {
      await go(page, "review");
      await review(page);
      site = (await publish(page, site.ownerId)).site;
    }
    const uid = site.ownerId,
      ref = db.doc("sites/" + uid);
    const sub = db.doc("subscriptions/" + uid),
      previous = (await sub.get()).data();
    await page.goto("/dashboard");
    const remove = button(page.locator(".home-site"), "삭제하기");
    await tap(remove);
    await confirm.waitFor();
    assert.equal((await ref.get()).get("revision"), site.revision);
    const submit = button(confirm, "삭제하기");
    if (!published) {
      // A stale dialog must never delete a newer edit.
      await ref.update({ revision: site.revision + 1 });
      await tap(submit);
      await confirm
        .getByRole("alert")
        .filter({ hasText: /다른 창/ })
        .waitFor();
      assert.ok((await ref.get()).exists);
      await tap(button(confirm, "취소"));
      await page.reload();
      await tap(remove);
    }
    const [result] = await Promise.all([
      page.waitForResponse((r) => r.url() === base + "/api/site/delete"),
      tap(submit),
    ]);
    assert.equal(result.status(), 200);
    assert.equal((await result.json()).revision, 0);
    await page.locator(".home-empty").waitFor();
    assert.equal(await page.locator(".home-delete").count(), 0);
    assert.equal((await ref.get()).exists, false);
    assert.deepEqual((await sub.get()).data(), previous);
    assert.equal((await ref.collection("media").limit(1).get()).empty, true);
    assert.equal((await bucket.getFiles({ prefix: "users/" + uid + "/media/" }))[0].length, 0);
    assert.equal((await db.doc("agreements/" + uid).get()).exists, true);
    if (published) {
      assert.equal((await db.doc("publicSites/" + site.slug).get()).exists, false);
      assert.equal((await db.doc("slugs/" + site.slug).get()).get("ownerId"), uid);
    }
    await page.reload();
    await page.locator(".home-empty").waitFor();
    await tap(page.getByRole("link", { name: "홈페이지 만들기", exact: true }));
    await page.locator(".ts-grid").waitFor();

    // A replacement after deletion must get a higher revision. Losing the
    // first reply must not be mistaken for another person's changes.
    await page.goto("/examples/florist");
    let starts = 0;
    page.on("request", (req) => {
      if (req.url() === base + "/api/site/start") starts++;
    });
    if (!published) {
      await page.route(
        "**/api/site/start",
        async (route) => {
          const response = await route.fetch();
          if (response.ok()) await route.abort("connectionreset");
          else await route.fulfill({ response });
        },
        { times: 1 },
      );
    }
    await tap(page.locator(".example-use"));
    await page
      .locator(".ts-opening [role=alert], .studio[data-slide=hero]")
      .first()
      .waitFor({ timeout: 65000 });
    assert.equal(
      await page.locator(".ts-opening [role=alert]").count(),
      0,
      "first save after deletion should open without a false conflict",
    );
    await step(page, "hero");
    const restarted = await saved(page, uid, "hero");
    assert.equal(starts, 1);
    assert.equal(restarted.status, "draft");
    assert.equal(restarted.exampleOrigin.slug, "florist");
    assert.ok(restarted.revision > site.revision);
    assert.deepEqual(restarted.draft, restarted.exampleOrigin.baseline);
    assert.deepEqual((await sub.get()).data(), previous);
    console.log(
      "PASS confirmed deletion",
      published ? "published, address and subscription preserved" : "draft, stale dialog blocked",
      "photos cleared, restart",
      published ? "normal response" : "lost response",
    );
  } finally {
    await ctx.close();
    if (site) {
      if (site.slug) {
        const alias = db.doc("slugs/" + site.slug);
        const reserved = await alias.get();
        if (reserved.exists) {
          assert.equal(reserved.get("ownerId"), site.ownerId);
          await alias.delete();
        }
      }
      await db.doc("siteRevisions/" + site.ownerId).delete();
    }
    await cleanup(user);
  }
}
try {
  await remove(false);
  await remove(true);
} finally {
  await closeQA();
}
