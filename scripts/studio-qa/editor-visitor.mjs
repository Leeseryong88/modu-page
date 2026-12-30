// Isolated local publication and routing. The browser only reaches loopback.
// No external domain, phone number or mailbox is contacted.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { begin, cleanup, closeQA, contextAt, identity, db, base, sizes } from "./editor-fixtures.mjs";
import {
  assertLayout,
  capture,
  field,
  go,
  labelTools,
  closeMap,
  publish,
  review,
  saved,
  step,
} from "./editor-actions.mjs";

const run = process.env.QA_RUN || "visitor";
assert.match(run, /^[a-z0-9-]{1,40}$/);
const phone = "01000000000";
const email = "hello@example.test";
const company = "다시 찾는 찻집";
const service = "아침에만 내리는 커피";
const note = "토요일 단체 예약과 메뉴를 문의드립니다.";

async function compose(p) {
  const form = p.locator("form.inquiry-form");
  await form.locator('input[id$="-name"]').fill("방문자");
  await form.locator('input[id$="-phone"]').fill(phone);
  const message = form.locator("textarea");
  assert.ok((await message.inputValue()).includes(service));
  await message.fill((await message.inputValue()) + note);
  await form.locator("input[type=checkbox]").check();
  await form.locator(".inquiry-submit").click();
}

async function design(p, user) {
  const first = await begin(p, { kind: "example", slug: "cafe" }, user);
  const uid = first.ownerId;
  const demoMessages = [];
  p.on("request", (req) => {
    if (req.url().startsWith(base + "/api/public/inquiries/")) demoMessages.push(req.method());
  });
  await go(p, "menu");
  await field(p, "name", company);
  const tools = await labelTools(p, "about");
  await tools.locator(".strip-visibility").click();
  await tools.locator(".strip-done").click();
  await closeMap(p);
  await field(p, "menu.projects", "찻집 풍경");
  await go(p, "hero");
  await p.locator('.work-canvas [data-path="actions.0.label"]').click();
  await field(p, "actions.0.label", "안으로 들어가기", { expectFocus: true });
  await p.locator('.sidebar-body [data-field="actions.0.target"]').selectOption("about");
  await go(p, "services");
  await field(p, "services.0.title", service);
  await go(p, "contact");
  await field(p, "email", email);
  await field(p, "businessInfo", "찻집 운영팀");
  await saved(p, uid, "contact");
  await p.locator(".work-bar .button").click();
  await p.locator(".studio[data-full-preview]").waitFor();
  await p.locator('.work-canvas [data-part="services"] .fo-request').first().click();
  await p.locator(".work-canvas .inquiry-section").waitFor();
  // editor-inquiry.mjs checks that all visitor inputs are inert here.
  assert.deepEqual(demoMessages, []);
  assert.equal((await db.doc("inboxes/" + uid).get()).exists, false);
  await p.locator(".work-bar .button").click();
  await step(p, "contact");
  await go(p, "review");
  await saved(p, uid, "review");
  await review(p);
  const { site } = await publish(p, uid);
  assert.equal(site.published.navigation.mode, "scroll");
  assert.ok(site.published.navigation.menuHidden.includes("about"));
  return site;
}

async function menu(p, id) {
  const header = p.locator(".fo-header");
  if (await header.locator(".fo-toggle").isVisible()) await header.locator(".fo-toggle").click();
  await header.locator('[data-menu="' + id + '"]').click();
}

async function visit(p, site) {
  const path = "/" + site.slug;
  await p.goto(path);
  const part = (id) => p.locator('[data-part="' + id + '"]');
  await part("services").waitFor();
  assert.equal(await p.locator('[data-menu="about"]').count(), 0);
  assert.equal(await p.locator('[data-menu="projects"]').textContent(), "찻집 풍경");
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await part("hero").getByText("안으로 들어가기", { exact: false }).click();
    await part("about").waitFor();
    assert.equal(new URL(p.url()).hash, "#about");
    assert.ok(await part("projects").isVisible());
    assert.equal(await p.locator(".fo-page[data-tabs=true]").count(), 0);
    assert.deepEqual(
      await p.locator("[data-part]").evaluateAll((rows) => rows.map((row) => row.dataset.part)),
      [
        "hero",
        ...site.published.navigation.order.filter((id) =>
          ["about", "projects", "services", "contact"].includes(id),
        ),
      ],
    );
    await assertLayout(p, "group " + width);
    await part("projects").locator(".fo-frame").first().click();
    const dialog = p.getByRole("dialog");
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "다음 사진" }).click();
    await dialog.getByRole("heading").filter({ hasText: site.published.projects[1].title }).waitFor();
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await menu(p, "contact");
    await part("contact").waitFor();
    await part("contact").getByText("찻집 운영팀", { exact: true }).waitFor();
    assert.equal(
      await part("contact").getByText(email, { exact: true }).getAttribute("href"),
      "mailto:" + email,
    );
    const credit=p.locator(".fo-footer a .fo-credit");
    assert.equal(await credit.innerText(), "Made with IsMyPage");
    assert.equal(await credit.locator("..").getAttribute("href"),base);
    await credit.scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>document.querySelector(".fo-credit use")?.getBBox().width>0);
    const bounds=await credit.boundingBox();
    assert.ok(bounds.x>=0 && bounds.x+bounds.width<=width+1,"footer credit clipped");
    if([320,390,1440].includes(width))await capture(p,"visitor-credit-"+width);
    await assertLayout(p, "footer " + width);
    await menu(p, "services");
    await part("services").waitFor();
    assert.equal(await part("projects").count(), 1);
    assert.equal(new URL(p.url()).hash, "#services");
    console.log("PASS local publication", width);
  }
  await p.goto(path + "#about");
  await part("about").waitFor();
  await p.reload();
  await part("about").waitFor();
  await menu(p, "services");
  await part("services").locator(".fo-request").first().click();
  await part("contact").waitFor();
  const received = p.waitForResponse((r) => r.url() === base + "/api/public/inquiries/" + site.slug);
  await compose(p);
  const response = await received;
  assert.equal(response.status(), 200);
  const { id } = await response.json();
  await p.getByText("문의가 접수됐어요.").waitFor();
  const inbox = db.doc("inboxes/" + site.ownerId);
  const stored = (await inbox.collection("messages").doc(id).get()).data();
  assert.equal((await inbox.get()).data().total, 1);
  assert.equal(stored.slug, site.slug);
  assert.equal(stored.siteName, company);
  assert.ok(stored.message.includes(service) && stored.message.includes(note));
  console.log("PASS preview suppression, public links, gallery, deep link, owner inbox");
}

const user = identity();
const owner = await contextAt(sizes[6]);
const guest = await contextAt(sizes[0]);
const errors = [];
let p, site;
try {
  p = await owner.newPage();
  p.on("pageerror", (e) => errors.push(e.name));
  site = await design(p, user);
  p = await guest.newPage();
  p.on("pageerror", (e) => errors.push(e.name));
  await visit(p, site);
  assert.deepEqual(errors, []);
} catch (error) {
  process.exitCode = 1;
  console.log(
    "FAIL visitor",
    error.name,
    error.message.split("\n").slice(0, 5).join(" ").slice(0, 300),
    error.stack
      .split("\n")
      .filter((l) => l.includes("editor-visitor"))
      .slice(0, 2),
  );
  if (p) await capture(p, run + "-failure").catch(() => {});
} finally {
  try {
    await Promise.all([guest.close(), owner.close()]);
    if (site) {
      // Remove only keys derived from this new local site's random address.
      const key = (v) => createHmac("sha256", process.env.INQUIRY_RATE_LIMIT_SECRET).update(v).digest("hex");
      await db.recursiveDelete(db.doc("inboxes/" + site.ownerId));
      await db.doc("inquiryLimits/site-" + key(site.slug)).delete();
      await db.doc("inquiryLimits/sender-" + key(site.slug + ":" + phone)).delete();
    }
    await cleanup(user);
  } finally {
    await closeQA();
  }
}
