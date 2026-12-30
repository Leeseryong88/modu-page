import { mkdir } from "node:fs/promises";
import { chromium, webkit, firefox } from "playwright";
const port = process.env.PORT || "3471";
if (!/^\d{4,5}$/.test(port)) throw Error("Local test ports only");
export const base = "http://127.0.0.1:" + port;
export const engine = process.env.ENGINE || "msedge";
export const browser = await (engine === "webkit"
  ? webkit.launch()
  : engine === "firefox"
    ? firefox.launch()
    : chromium.launch({
        ...(engine === "chromium"
          ? { executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" }
          : { channel: "msedge" }),
        headless: true,
        // Exercise the real Windows/Linux scroll gutter in the stability suite.
        ignoreDefaultArgs: process.env.QA_SHOW_SCROLLBARS === "1" ? ["--hide-scrollbars"] : undefined,
      }));
export const errors = [];
export const out = process.env.MODU_UX_QA === "1" ? ".local/modu-qa/regression" : "docs/modu-studio";
export const scratch = ".local/modu-qa";
await Promise.all([out, scratch].map((path) => mkdir(path, { recursive: true })));
export async function screen(p, name, fullPage = false) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(350);
  await p.screenshot({
    path: (name.startsWith("_") ? scratch : out) + "/" + name + ".jpg",
    quality: 86,
    animations: "disabled",
    fullPage,
  });
}
export async function pageFor(width = 1440, height = 900, { hasTouch = width < 600 } = {}) {
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    isMobile: engine !== "firefox" && width < 600,
    hasTouch,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  });
  const p = await context.newPage();
  p.setDefaultTimeout(22000);
  p.on("pageerror", (e) => {
    console.log("ERROR", e.message.slice(0, 180));
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Failed to load resource")) {
      console.log("console", m.text().slice(0, 220));
      errors.push(m.text());
    }
  });
  p.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("/api/")) console.log(r.status(), r.url().split("?")[0]);
  });
  return p;
}
export async function chooseGoogleAccount(p, name) {
  if (!name || !/^[a-zA-Z0-9._-]+$/.test(name)) throw Error("Specify an emulator test name");
  const popup = p.waitForEvent("popup");
  await p.locator(".google-auth-button").click();
  const g = await popup;
  await g.waitForURL("http://127.0.0.1:9099/**");
  await g.waitForLoadState("domcontentloaded");
  if (new URL(g.url()).origin !== "http://127.0.0.1:9099") throw Error("Emulator only");
  await g.waitForTimeout(350);
  if (await g.getByText(name + "@example.test", { exact: true }).count()) {
    await g
      .getByText(name + "@example.test", { exact: true })
      .first()
      .click();
  } else {
    await g
      .getByText(/add new account/i)
      .last()
      .click();
    await g.locator("#email-input").fill(name + "@example.test");
    await g.locator("#display-name-input").fill("모두 연습");
    await g.locator("#sign-in").click();
  }
  return g;
}
export async function login(p, where = "/dashboard/editor", name = "") {
  if (where) await p.goto(where);
  const g = await chooseGoogleAccount(p, name);
  try {
    await p.waitForURL("**/dashboard/editor**");
    if(process.env.MODU_UX_QA==="1"){
      await p.locator(".mp-consent, .start-looks, .starter-preview-action, .work-canvas, .start-page, .editor-page").first().waitFor();
      const form=p.locator(".mp-consent");
      if(await form.count()){
        for(const item of await form.locator("input").all())await item.check();
        await form.locator(".mp-primary").click();
        await form.waitFor({state:"detached"});
      }
    }
  } catch (error) {
    const popup = g.isClosed() ? "closed" : new URL(g.url()).pathname;
    const message = await p.locator(".auth-card .field-error").allTextContents();
    console.log("Emulator login failed", new URL(p.url()).pathname, popup, message);
    await screen(p, "_login-failed-" + engine);
    throw error;
  }
}
