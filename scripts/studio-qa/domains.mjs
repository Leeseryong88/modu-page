// Run against next start built with the demo Firebase project and production
// NEXT_PUBLIC_SITE_URL. All application traffic, including uploads, stays local.
import assert from "node:assert/strict";
import { request } from "node:http";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { base, browser, pageFor, errors, screen } from "./session.mjs";
import { start, publish, button, pageReady } from "./actions.mjs";

const { FIREBASE_PROJECT_ID: projectId, FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST } = process.env;
assert.equal(projectId, "demo-woori");
assert.equal(FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
assert.equal(FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
const db = getFirestore(initializeApp({ projectId }));
const main = "https://www.ismypage.com";
const legacy = "https://modu-page.vercel.app";
const slug = "demo-" + Date.now().toString(36);
const home = "https://" + slug + ".ismypage.com";

// Playwright cannot override Host via route.continue. Preserve the actual
// browser origin and send the HTTP request directly to the loopback server.
function local(url, method = "GET", headers = {}, body) {
  const u = new URL(url);
  const port = new URL(base).port;
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: "127.0.0.1", port, method, path: u.pathname + u.search,
      headers: { ...headers, host: u.host, "accept-encoding": "identity" },
    }, (res) => {
      const data = [];
      res.on("data", (chunk) => data.push(chunk));
      res.on("end", () => {
        const headers = {};
        for (const [name, value] of Object.entries(res.headers)) {
          if (!["connection", "keep-alive", "transfer-encoding", "content-length"].includes(name))
            headers[name] = Array.isArray(value) ? value.join("\n") : value;
        }
        resolve({ status: res.statusCode, headers, body: Buffer.concat(data) });
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function visitor() {
  const p = await pageFor(390, 844);
  await p.context().route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (![main, legacy, home].includes(url.origin)) return route.abort();
    const response = await local(req.url(), req.method(), await req.allHeaders(), req.postDataBuffer());
    await route.fulfill(response);
  });
  return p;
}

try {
  const p = await pageFor(320, 640);
  // Keep the Firebase Auth emulator popup on loopback. Map editor API requests
  // to www at the server boundary. Visitor requests keep their real origin.
  await p.route(base + "/api/**", async (route) => {
    const req = route.request();
    const headers = await req.allHeaders();
    if (headers.origin === base) headers.origin = main;
    const response = await local(req.url().replace(base, main), req.method(), headers, req.postDataBuffer());
    await route.fulfill(response);
  });
  await start(p, slug, 4);
  const hero = p.locator(".work-canvas .pc-visual");
  const previous = await hero.locator("img").getAttribute("src");
  await hero.tap();
  await p.locator(".photo-tools input").setInputFiles("public/images/examples-expanded/cafe-bar.webp");
  await p.waitForFunction((old) => document.querySelector(".work-canvas .pc-image")?.getAttribute("src") !== old, previous);
  await pageReady(p);
  await button(p.locator(".photo-tools"), "완료").click();
  const site = await publish(p, slug, "domain-publish", undefined, home);
  const ref = db.doc("publicSites/" + slug);
  await ref.update({ statsEnabled: true });

  const v = await visitor();
  for (const link of [legacy + "/" + slug, main + "/" + slug, home + "/?utm_source=test&slug=other"]) {
    assert.equal((await v.goto(link)).status(), 200, link);
    await pageReady(v);
    assert.equal(await v.locator(".pc-name").first().textContent(), site.published.name);
    assert.equal(await v.locator('link[rel="canonical"]').getAttribute("href"), home);
    assert.equal(await v.locator('meta[property="og:url"]').getAttribute("content"), home);
  }
  await screen(v, "domain-visitor");
  const image = await v.locator('meta[property="og:image"]').getAttribute("content");
  assert.ok(image.startsWith(home + "/share/"));
  const card = await local(image);
  assert.equal(card.status, 200);
  assert.match(card.headers["content-type"], /image\/jpeg/);
  const photo = await v.locator(".pc-image").first().evaluate((i) => i.currentSrc);
  assert.equal(new URL(photo).searchParams.get("site"), slug);
  assert.equal((await local(photo.replace("site=" + slug, "site=other"))).status, 404);
  const proof = await v.locator("#modu-visitor").getAttribute("data-visits");
  assert.ok(proof);
  const views = await v.evaluate(async ({ slug, proof }) => (await fetch("/api/public/views/" + slug, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ view: true, first: true, phone: true, parts: [], proof }),
  })).status, { slug, proof });
  assert.equal(views, 204);
  const form = v.locator(".inquiry-form");
  await form.locator('input[id$="-name"]').fill("모두 연습");
  await form.locator('input[id$="-phone"]').fill("010-0000-0000");
  await form.locator("textarea").fill("방문 예약을 하고 싶어요.");
  await form.locator("input[type=checkbox]").check();
  await form.locator(".inquiry-submit").click();
  await v.locator(".inquiry-received").waitFor();
  await p.goto("/dashboard/inquiries");
  await p.locator(".inbox-list-item").first().waitFor();
  assert.equal(await p.locator(".inbox-list-item").count(), 1);
  await p.goto("/dashboard");
  await p.locator('a[href="' + home + '"]').first().waitFor({ state: "attached" });
  for (const path of ["/dashboard", "/api/public/inquiries/other", "/api/public/views/other", "/other"]) {
    assert.equal((await local(home + path)).status, 404, path);
  }
  assert.equal((await local("https://unused.ismypage.com/")).status, 404);
  await ref.update({ accessUntil: 1 });
  for (const url of [home, main + "/" + slug, image, photo]) assert.equal((await local(url)).status, 404, url);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await db.terminate();
}
