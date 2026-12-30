// Local, disposable accounts only. The shared fixture denies non-emulator requests.
import assert from "node:assert/strict";
import { begin, cleanup, closeQA, contextAt, db, identity, sizes } from "./editor-fixtures.mjs";
import { assertLayout, capture } from "./editor-actions.mjs";
import { accessibilityIssues } from "./editor-axe.mjs";

export async function dashboardChecks(suite, check) {
  const widths = process.argv.slice(2).map(Number);
  try {
    for (const size of sizes) {
      const [width] = size;
      if (widths.length && !widths.includes(width)) continue;
      const context = await contextAt(size),
        user = identity();
      const p = await context.newPage();
      const failures = [];
      p.on("pageerror", (error) => failures.push(error.name));
      const tap = (loc) => (width <= 768 ? loc.tap() : loc.click());
      const button = (name, where = p) => where.getByRole("button", { name, exact: true });
      let stage = "start";
      const at = (name) => {
        stage = name;
      };
      const shoot = async (name, axe = false) => {
        if (name) stage = name;
        await p.evaluate(() => document.fonts.ready);
        await assertLayout(p, stage);
        const overflow = await p
          .locator(
            ".manager-main,.manager-links,.version-list,.version-actions,.sns-save,.sns-panels,.share-switch,.share-field,.sns-images",
          )
          .evaluateAll((list) =>
            list.filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2).map((e) => e.className),
          );
        assert.deepEqual(overflow, [], stage);
        if (axe && (width === 320 || width === 1440)) {
          const violations = await accessibilityIssues(p);
          if (violations.length) console.error("axe", JSON.stringify(violations).slice(0, 1100));
          assert.deepEqual(violations, [], stage + " accessibility");
        }
        const css = await p.addStyleTag({
          content: ".manager-account > div > span {visibility:hidden!important}",
        });
        await capture(p, suite + "-" + name + "-" + width);
        await css.evaluate((el) => el.remove());
      };
      try {
        const site = await begin(p, { kind: "example", slug: "cafe" }, user);
        const ref = db.doc("sites/" + site.ownerId);
        const current = async () => (await ref.get()).data();
        await check({ p, tap, button, site, width, current, ref, at, shoot });
        assert.deepEqual(failures, []);
        console.log("PASS", suite, width);
      } catch (err) {
        console.error(
          "FAIL",
          suite,
          width,
          stage,
          err.message.slice(0, 260),
          err.stack?.match(/editor-[\w-]+\.mjs:\d+/g)?.slice(0, 2),
          failures,
        );
        process.exitCode = 1;
      } finally {
        await context.close();
        await cleanup(user);
      }
    }
  } finally {
    await closeQA();
  }
}
