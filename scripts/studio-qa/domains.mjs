// Run against next start built with the demo Firebase project and production
// NEXT_PUBLIC_SITE_URL. All application traffic, including uploads, stays local.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { request } from "node:http";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { mockIframeTransport } from "./editor-popup.mjs";
import { base, pageFor, errors, screen } from "./session.mjs";
import { button, pageReady } from "./actions.mjs";
import { begin, identity, cleanup, closeQA } from "./editor-fixtures.mjs";
import { go, review, saved, upload } from "./editor-actions.mjs";

const { FIREBASE_PROJECT_ID: projectId, FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST } = process.env;
assert.equal(projectId, "demo-woori");
assert.equal(FIRESTORE_EMULATOR_HOST, (process.env.MODU_CLOUD_EMULATORS === "1" ? "127.0.0.1:8180" : "127.0.0.1:8080"));
assert.equal(FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
const db = getFirestore(initializeApp({ projectId }));
const main = "https://www.ismypage.com";
const legacy = "https://modu-page.vercel.app";
const slug = "demo-" + Date.now().toString(36);
const home = "https://" + slug + ".ismypage.com";
const nextSlug = slug + "-new";
const changedHome = "https://" + nextSlug + ".ismypage.com";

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
    if (![main, legacy, home, changedHome].includes(url.origin)) return route.abort();
    const response = await local(req.url(), req.method(), await req.allHeaders(), req.postDataBuffer());
    // Playwright does not re-route an HTTP redirect. Never let the test
    // browser follow an unhandled redirect to a real host.
    if (response.status >= 300 && response.status < 400 && response.headers.location)
      return route.abort();
    await route.fulfill(response);
  });
  return p;
}

// The editor now restores a single slide or its final check dialog. Use the
// same explicit address, one content acknowledgement and publish control.
async function openReview(p) {
  await p.locator(".studio[data-free]").waitFor();
  if (!(await p.locator('.studio[data-slide="review"]').count())) await go(p,"review");
  await p.locator(".publication-dialog #field-slug").waitFor();
}

async function publish(p, ownerId, first = false) {
  await openReview(p);
  const dialog = p.locator(".publication-dialog");
  const address = dialog.locator("#field-slug");
  if (first) await address.fill(slug);
  assert.equal(await address.inputValue(),slug);
  assert.equal(await dialog.locator(".slug-preview").textContent(),home);
  assert.equal(await dialog.locator(".slug-suffix").textContent(),".ismypage.com");
  await dialog.locator(".mp-publish strong").waitFor();
  await review(p);
  await saved(p,ownerId,"review");
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if (first) await screen(p,"domain-publish");
  const [response] = await Promise.all([
    p.waitForResponse(r=>r.url()===base+"/api/site/publish"),
    dialog.locator(".gs-next").click()
  ]);
  assert.equal(response.status(),200);
  const site = await response.json();
  assert.equal(site.slug,slug);
  assert.equal(site.status,"published");
  const result=p.locator(".publication-result");
  await result.locator(".site-qr img").waitFor();
  assert.equal(await result.locator("footer a").getAttribute("href"),home);
  if (first) {
    await screen(p,"domain-publish-result");
    const download = p.waitForEvent("download");
    await button(result,"QR 코드 저장").click();
    assert.equal((await download).suggestedFilename(),slug+"-qr.png");
    await p.context().grantPermissions(["clipboard-write","clipboard-read"],{origin:base});
    await button(result,"주소 복사").click();
    await result.locator(".publication-link [data-copied=true]").waitFor();
    assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),home);
  }
  await button(result,"계속 편집하기").click();
  return site;
}

const user = identity();
let ownerId;
try {
  const p = await pageFor(320, 640);
  await p.context().route("**/*", route => {
    const origin = new URL(route.request().url()).origin;
    return [base, "http://127.0.0.1:9099"].includes(origin) ? route.continue() : route.abort();
  });
  await mockIframeTransport(p.context(), base);
  // Keep the Firebase Auth emulator popup on loopback. Map editor API requests
  // to www at the server boundary. Visitor requests keep their real origin.
  await p.route(base + "/api/**", async (route) => {
    const req = route.request();
    const headers = await req.allHeaders();
    if (headers.origin === base) headers.origin = main;
    const response = await local(req.url().replace(base, main), req.method(), headers, req.postDataBuffer());
    await route.fulfill(response);
  });
  const first = await begin(p, { kind: "example", slug: "cafe" }, user);
  ownerId=first.ownerId;
  await go(p, "hero");
  const target = p.locator(".work-canvas .slide-change-photo,.work-canvas .fo-add-hero").first();
  const photoCopy = await upload(p,target,0,{touch:true});
  assert.equal((await saved(p,first.ownerId,"hero")).draft.hero.id,photoCopy.id);
  const site = await publish(p,first.ownerId,true);
  const ref = db.doc("publicSites/" + slug);
  await ref.update({ statsEnabled: true });

  const v = await visitor();
  for (const link of [legacy + "/" + slug, main + "/" + slug, home + "/?utm_source=test&slug=other"]) {
    const res = await local(link);
    if (res.status === 307) assert.equal(new URL(res.headers.location).origin,home);
    const destination = res.status === 307 ? res.headers.location : link;
    assert.equal((await v.goto(destination)).status(), 200, link);
    await pageReady(v);
    assert.equal(await v.locator(".pc-name").first().textContent(), site.published.heroTitle || site.published.name);
    assert.equal(await v.locator('link[rel="canonical"]').getAttribute("href"), home);
    assert.equal(await v.locator('meta[property="og:url"]').getAttribute("content"), home);
  }
  const credit = v.locator(".fo-footer a .fo-credit");
  assert.equal(await credit.innerText(), "Made with IsMyPage");
  assert.equal(await credit.locator("..").getAttribute("href"),main);
  await v.waitForFunction(()=>document.querySelector(".fo-credit use")?.getBBox().width>0);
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
  await p.goto("/dashboard?view=settings");
  await p.locator('a[href="' + home + '"]').first().waitFor({ state: "attached" });
  await button(p, "주소 변경").click();
  const address = p.locator(".address-dialog");
  const confirm = button(address, "새 주소로 변경");
  await address.getByLabel("새 주소", {exact: true}).fill("www");
  assert.equal(await confirm.isDisabled(), true);
  await address.getByLabel("새 주소", {exact: true}).fill(nextSlug);
  await address.getByText("사용할 수 있는 주소예요.").waitFor();
  assert.equal(await address.locator(".address-next").textContent(), changedHome);
  assert.ok(await address.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await screen(p, "domain-change");
  await confirm.click();
  await address.waitFor({state:"detached"});
  await p.locator('a[href="' + changedHome + '"]').first().waitFor({state:"attached"});
  await button(p,"주소 변경").click();
  await address.getByText(/30일에 한 번/).waitFor();
  await button(address, "확인").click();
  await screen(p, "domain-changed");
  for (const original of [home + "/", main + "/" + slug, legacy + "/" + slug]) {
    const redirect = await local(original + "?utm_source=qr");
    assert.equal(redirect.status, 307);
    assert.equal(redirect.headers.location, changedHome + "/?utm_source=qr");
  }
  assert.equal((await local(image)).status, 200);
  assert.equal((await local(photo)).status, 200);
  // A form or a visit from a tab opened before the switch still belongs to this site.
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
  // Playwright only intercepts the first URL of a redirect chain. Resolve the
  // response on loopback, then let the browser load the verified destination.
  const moved = await local(home + "/?utm_source=qr");
  assert.equal(moved.status, 307);
  assert.equal(moved.headers.location, changedHome + "/?utm_source=qr");
  assert.equal((await local(moved.headers.location)).status, 200);
  assert.equal((await v.goto(moved.headers.location + "#schedule")).status(), 200);
  await pageReady(v);
  assert.equal(v.url(), changedHome + "/?utm_source=qr#schedule");
  assert.equal(await v.locator('link[rel="canonical"]').getAttribute("href"), changedHome);
  assert.equal(await v.locator('meta[property="og:url"]').getAttribute("content"), changedHome);
  assert.equal(await v.locator(".pc-name").first().textContent(), site.published.heroTitle || site.published.name);
  assert.equal(new URL(await v.locator(".pc-image").first().evaluate(i=>i.currentSrc)).searchParams.get("site"), nextSlug);
  await p.goto("/dashboard/editor");
  await openReview(p);
  await button(p.locator(".publication-dialog"), "주소 변경").click();
  await address.getByText(/30일에 한 번/).waitFor();
  await button(address, "확인").click();
  assert.equal(await p.locator("#field-slug").inputValue(), nextSlug);
  await p.locator(".publication-dialog .dialog-close").click();
  // Advance only the emulator record to exercise the next permitted rename
  // from the editor and verify that the subsequent publish uses its revision.
  await db.doc("sites/" + site.ownerId).update({ addressChangedAt: Date.now() - 31 * 86400000 });
  await p.reload();
  await openReview(p);
  await button(p.locator(".publication-dialog"), "주소 변경").click();
  await address.getByLabel("새 주소", {exact:true}).fill(slug);
  await address.getByText("사용할 수 있는 주소예요.").waitFor();
  await confirm.click();
  await address.waitFor({state:"detached"});
  assert.equal(await p.locator("#field-slug").inputValue(), slug);
  await p.locator(".publication-dialog .dialog-close").click();
  await publish(p,site.ownerId);
  assert.equal((await local(changedHome)).status, 307);
  await p.goto("/dashboard");
  await p.locator('a[href="' + home + '"]').first().waitFor({ state: "attached" });
  for (const path of ["/dashboard", "/dashboard/support", "/dashboard/admin/support", "/api/support", "/api/public/inquiries/other", "/api/public/views/other", "/other"]) {
    assert.equal((await local(home + path)).status, 404, path);
  }
  assert.equal((await local("https://unused.ismypage.com/")).status, 404);
  await ref.update({ accessUntil: 1 });
  for (const url of [home, changedHome, main + "/" + slug, image, photo]) assert.equal((await local(url)).status, 404, url);
  assert.deepEqual(errors, []);
  console.log("PASS local domain, redirects, QR, address changes, form, expired access");
} finally {
  try {
    if (ownerId) {
      const record=(await db.doc("sites/"+ownerId).get()).data();
      assert.equal(record?.ownerId,ownerId);
      const key=(v)=>createHmac("sha256",process.env.INQUIRY_RATE_LIMIT_SECRET).update(v).digest("hex");
      const refs = [db.doc("inboxes/"+ownerId),db.doc("siteStats/"+ownerId)];
      const addresses = [slug,nextSlug];
      for (const name of addresses) {
        const ref=db.doc("slugs/"+name);
        const existing=await ref.get();
        if (!existing.exists) continue;
        assert.equal(existing.get("ownerId"),ownerId);
        if(name!==record.slug) refs.push(ref);
        refs.push(db.doc("inquiryLimits/site-"+key(name)),db.doc("inquiryLimits/sender-"+key(name+":01000000000")));
      }
      if(record.addressId){
        const target=db.doc("addressTargets/"+record.addressId);
        assert.equal((await target.get()).get("ownerId"),ownerId);
        refs.push(target);
      }
      for(const ref of refs)await db.recursiveDelete(ref);
      assert.ok((await db.getAll(...refs)).every(snap=>!snap.exists));
    }
    await cleanup(user);
  } finally { await closeQA(); await db.terminate(); }
}
