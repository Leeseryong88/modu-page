import { layoutIssues } from "./editor-layout.mjs";
// Optional second engine with the system's Firefox via WebDriver BiDi.
import puppeteer from "puppeteer-core";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import {
  identity,
  cleanup,
  closeQA,
  base,
  catalog,
  compareSource,
  db,
  sizes,
  photos,
} from "./editor-fixtures.mjs";

const user = identity();
let stage = "launch",
  browser;
const log = (x) => console.log((stage = x));
const errors = [];
try {
  assert.ok(process.env.QA_FIREFOX, "Set QA_FIREFOX to the system Firefox executable");
  browser = await puppeteer.launch({
    browser: "firefox",
    protocol: "webDriverBiDi",
    headless: true,
    executablePath: process.env.QA_FIREFOX,
    timeout: 60000,
    extraPrefsFirefox: {
      "intl.accept_languages": "ko-KR,ko",
      "dom.webnotifications.enabled": false,
      "network.captive-portal-service.enabled": false,
      "network.connectivity-service.enabled": false,
      "datareporting.healthreport.uploadEnabled": false,
      "app.update.enabled": false,
    },
  });
  log(await browser.version());
  const p = (await browser.pages())[0] || (await browser.newPage());
  p.setDefaultTimeout(17500);
  await p.setRequestInterception(true);
  p.on("request", (r) => {
    const { origin, protocol } = new URL(r.url());
    if (["data:", "blob:"].includes(protocol) || [base, "http://127.0.0.1:9099"].includes(origin))
      void r.continue();
    else void r.abort();
  });
  p.on("pageerror", (e) => errors.push(e.name));
  const show = (s) => p.waitForSelector(s, { visible: true });
  const click = async (s) => {
    const el = await show(s);
    await el.click();
  };
  const fill = async (s, v) => {
    await show(s);
    await p.locator(s).fill(v);
    assert.equal(await p.$eval(s, (el) => el.value), v);
  };
  const step = (id) => show('.studio[data-slide="' + id + '"]');
  const next = async (id) => {
    await click(".gs-jump");
    await click('.studio-map [data-step="' + id + '"]');
    await step(id);
    log(id);
  };
  await p.setViewport({ width: 390, height: 844 });
  await p.goto(base + "/examples/cafe");
  await click(".example-use");
  log("login");
  await click('.auth-card a[href^="/signup"]');
  await show("#confirmation:enabled");
  for (const [s, value] of [
    ["#email", user.email],
    ["#password", user.password],
    ["#confirmation", user.password],
  ])
    await fill(s, value);
  await click(".auth-card button[type=submit]");
  log("consent");
  await show(".mp-consent");
  for (const option of await p.$$(".mp-consent input")) await option.click();
  await click(".mp-consent .mp-primary:enabled");
  log("confirm");
  await show(".ts-decision .button");
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start"),
    (await p.$$(".ts-decision .button")).at(-1).click(),
  ]);
  assert.equal(response.status(), 200);
  await step("hero");
  const uid = (await response.json()).ownerId;
  const readSite = async () => (await db.doc("sites/" + uid).get()).data();
  const site = await readSite();
  log("source " + (await compareSource(site, { kind: "example", slug: "cafe" })));
  const waitForSave = async (id) => {
    await p.waitForSelector('.studio-save[aria-label*="저장 완료"]');
    const data = await readSite();
    assert.equal(data.guide.current, id);
    return data.draft;
  };
  await next("menu");
  const name = "파이어폭스 동네 카페";
  await fill('.gm-form [data-field="name"]', name);
  assert.deepEqual(await waitForSave("menu"), { ...site.draft, name });
  const first = catalog.menuSections(site.draft)[0];
  await click(".gs-jump");
  await click('[data-rename="' + first + '"]');
  await fill('[data-menu-input="' + first + '"]', "매장 안내");
  await click(".strip-done");
  await click(".studio-map-dialog .dialog-close");
  await next("hero");
  const inspector = async () => {
    if (!(await p.$(".sidebar-body .content-panel"))) await click(".slide-tabs button:first-child");
    await show(".sidebar-body .content-panel");
  };
  await inspector();
  const tagline = "주말에 만나는 신메뉴";
  await fill('.sidebar-body [data-field="tagline"]', tagline);
  const photo = '.sidebar-body [data-placement="hero"]';
  await click(photo);
  log("upload");
  const input = await p.waitForSelector(".sidebar-body .library-upload input[type=file]");
  const [upload] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/media/upload"),
    input.uploadFile(resolve(photos[18])),
  ]);
  assert.ok(upload.ok());
  const pic = await upload.json();
  await p.waitForSelector(".library-upload", { hidden: true });
  await inspector();
  const after = await waitForSave("hero");
  assert.equal(after.navigation.names[first], "매장 안내");
  assert.equal(after.tagline, tagline);
  assert.equal(after.hero.id, pic.id);
  assert.deepEqual(after.projects, site.draft.projects);
  log("reload");
  await p.reload();
  await step("hero");
  await inspector();
  assert.equal(await p.$eval('.sidebar-body [data-field="tagline"]', (el) => el.value), tagline);
  assert.deepEqual(await waitForSave("hero"), after);
  async function checkView(stage) {
    for (const [width, height] of sizes) {
      await p.setViewport({ width, height });
      await p.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
      const issues = await p.evaluate(layoutIssues);
      if (issues.length) console.error(issues);
      assert.deepEqual(issues, []);
      log("PASS " + stage + " " + width);
    }
  }
  await checkView("editor");
  await click(".work-bar .button");
  await show(".studio[data-full-preview]");
  assert.ok((await p.$eval(".business-site", (el) => el.textContent)).includes(name));
  await checkView("preview");
  assert.deepEqual(errors, []);
  log("PASS Firefox");
} catch (e) {
  console.error("Firefox", stage, e.name);
  process.exitCode = 1;
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      await cleanup(user);
    } finally {
      await closeQA();
    }
  }
  console.log("cleaned Firefox");
}
