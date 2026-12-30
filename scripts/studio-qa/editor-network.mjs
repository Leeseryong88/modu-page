// The second loopback port represents a destination outside the QA allowlist.
// Neither the blocked requests nor the local mock may reach its HTTP server.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { base, closeQA, contextAt } from "./editor-fixtures.mjs";

async function verify(width, other) {
  const context = await contextAt([width, 844]);
  try {
    const page = await context.newPage();
    await page.goto("/use-cases", { waitUntil: "networkidle" });
    const request = (url) =>
      page.evaluate(async (href) => {
        try {
          const response = await fetch(href, { cache: "no-store" });
          await response.arrayBuffer();
          return response.status;
        } catch {
          return 0;
        }
      }, url);

    const target = other + "/demo";
    async function expectBlocked() {
      const [, status] = await Promise.all([
        page.waitForEvent("requestfailed", (r) => r.url() === target),
        request(target),
      ]);
      assert.equal(status, 0);
    }
    await expectBlocked();
    await context.route(
      target,
      (route) =>
        route.fulfill({
          status: 200,
          headers: { "access-control-allow-origin": base },
          body: "local mock",
        }),
      { times: 1 },
    );
    assert.equal(await request(target), 200);
    await expectBlocked();

    // Keep other local requests in flight as a one-shot page mock expires.
    for (let i = 0; i < 32; i++) {
      const icon = base + "/favicon.ico?probe=" + i;
      await page.route(icon, (route) => route.fulfill({ status: 503, body: "retry" }), { times: 1 });
      const statuses = await Promise.all([request(icon), request(icon + "&other=1"), request(icon)]);
      assert.deepEqual(statuses.sort(), [200, 200, 503]);
    }
    console.log("PASS network", width, "32 one-shot mocks and 64 local requests");
  } finally {
    await context.close();
  }
}

let received = 0;
const other = createServer((_, res) => {
  received++;
  res.end("unexpected");
});
try {
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  for (const width of [390, 1440]) await verify(width, "http://127.0.0.1:" + other.address().port);
  assert.equal(received, 0, "A blocked or mocked request reached another server");
} finally {
  other.close();
  await closeQA();
}
