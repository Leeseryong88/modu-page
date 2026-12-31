import { demoTransport } from "./editor-popup.mjs";
import { layoutIssues } from "./editor-layout.mjs";
import { ideaIssues } from "./editor-idea-layout.mjs";
// Optional WebKitGTK coverage through a local W3C WebKitWebDriver.
// MiniBrowser's own toolbar imposes a minimum outer width. A same-origin
// frame gives its unmodified document a measured viewport down to 320px.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  auth,
  base,
  catalog,
  cleanup,
  closeQA,
  compareSource,
  db,
  identity,
  photos,
  sizes,
} from "./editor-fixtures.mjs";

const user = identity();
const host = "http://127.0.0.1:4409";
let stage = "start",
  session;
const log = (s) => console.log((stage = s));
async function request(path, body, method = body === undefined ? "GET" : "POST") {
  const result = await fetch(host + path, {
    method,
    ...(body !== undefined && { body: JSON.stringify(body) }),
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(45000),
  });
  const { value } = await result.json();
  if (!result.ok)
    throw Error("WebDriver " + value.error + (stage === "photo" ? " " + value.message.slice(0, 55) : ""));
  return value;
}
const command = (path, ...args) => request("/session/" + session.sessionId + path, ...args);
const js = (script, ...args) => command("/execute/sync", { script, args });
async function until(read) {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(120);
  }
  throw Error("Timeout");
}
const exists = (selector) => until(() => js("return !!document.querySelector(arguments[0])", selector));
const element = async (selector) => {
  await exists(selector);
  const el = await command("/element", { using: "css selector", value: selector });
  return "/element/" + el["element-6066-11e4-a52e-4f735466cecf"];
};
const click = async (selector) => command((await element(selector)) + "/click", {});
async function fill(selector, text) {
  const path = await element(selector);
  if (await command(path + "/property/value")) {
    await command(path + "/click", {});
    await js("document.querySelector(arguments[0]).select()", selector);
  }
  await command(path + "/value", { text });
  const value = await command(path + "/property/value");

  assert.ok(value === text, "Input mismatch");
}
const field = (key) => '.sidebar-body [data-field="' + key + '"]';
const step = (id) => exists('.studio[data-slide="' + id + '"]');
async function next(id) {
  await click('.studio-map [data-step="' + id + '"]');
  await step(id);
  log(id);
}
try {
  const preferences = {
    capabilities: {
      alwaysMatch: {
        proxy: {
          proxyType: "manual",
          httpProxy: "127.0.0.1:1",
          sslProxy: "127.0.0.1:1",
          noProxy: ["127.0.0.1", "localhost"],
        },
      },
    },
  };
  try {
    session = await request("/session", preferences);
  } catch (error) {
    // An idle WebKitGTK driver can time out before it launches a window.
    // Retry only that handshake, and only if there is no session in use.
    if (error.name !== "TimeoutError" || !(await request("/status")).ready) throw error;
    console.warn("WebKitGTK session startup timed out with a ready driver. Retrying once.");
    session = await request("/session", preferences);
  }
  log(session.capabilities.browserName + " " + session.capabilities.browserVersion);
  await command("/window/rect", { width: 1440, height: 980, x: 0, y: 0 });
  const slug = "florist";
  await command("/url", { url: base + "/examples/" + slug });
  assert.equal(await js("return location.origin"), base);
  await click(".example-use");
  log("signup");
  await click('.auth-card a[href^="/signup"]');
  const authHost = "http://127.0.0.1:9099";
  const transport = () => js("(" + demoTransport.toString() + ")(arguments[0],arguments[1])", base, authHost);
  await exists('a[href^="/login"]');
  await exists(".google-auth-button:enabled");
  const parent = await command("/window");
  await transport();
  await click(".google-auth-button");
  log("provider frame");
  const iframe = 'iframe[src^="' + authHost + '/emulator/auth/iframe"]';
  await exists(iframe);
  const frame = await command("/element", { using: "css selector", value: iframe });
  await command("/frame", { id: frame });
  await until(() => js("return typeof window.gapi_onload==='function'"));
  await transport();
  await command("/frame", { id: null });
  log("provider account");
  if (
    await js("return document.querySelector('.auth-card [role=alert]')?.innerText.includes('팝업이 차단')")
  ) {
    log("blocked first popup, retry with initialized iframe");
    await click(".google-auth-button:enabled");
  }
  const popup = await until(async () => {
    const problem = await js("return document.querySelector('.auth-card [role=alert]')?.innerText");
    if (problem) throw Error(problem);
    return (await command("/window/handles")).find((id) => id !== parent);
  });
  await command("/window", { handle: popup });
  await until(() => js("return location.origin===arguments[0]", authHost));
  await click("#add-account-button button");
  await fill("#email-input", user.email);
  await fill("#display-name-input", "모두 연습");
  await click("#sign-in");
  await command("/window", { handle: parent });
  log("consent");
  await exists(".mp-consent input");
  for (const input of await command("/elements", { using: "css selector", value: ".mp-consent input" })) {
    await command("/element/" + input["element-6066-11e4-a52e-4f735466cecf"] + "/click", {});
  }
  await click(".mp-consent .mp-primary:enabled");
  log("open example");
  await step("hero");
  const { uid } = await auth.getUserByEmail(user.email);
  const read = async () => (await db.doc("sites/" + uid).get()).data();
  const original = await read();
  log("source " + (await compareSource(original, { kind: "example", slug })));
  async function saved(id) {
    await exists('.studio-save[aria-label*="저장 완료"]');
    const site = await read();
    assert.equal(site.guide.current, id);
    return site.draft;
  }
  await next("menu");
  const name = "오후의 꽃바구니";
  await fill('.gm-form [data-field="name"]', name);
  assert.deepEqual(await saved("menu"), { ...original.draft, name });
  const first = catalog.menuSections(original.draft)[0];
  await click('[data-rename="' + first + '"]');
  await fill('[data-menu-input="' + first + '"]', "꽃 선물");
  await click(".strip-done");
  await next("hero");
  const tagline = "오늘 만나는 꽃과 향기";
  await fill(field("tagline"), tagline);
  await click('.sidebar-body [data-placement="hero"]');
  log("photo");
  await command((await element(".sidebar-body .library-upload input[type=file]")) + "/value", {
    text: resolve(photos.find((file) => file.endsWith("/wedding-2.webp"))),
  });
  await exists(".sidebar-body .content-panel");
  const changed = await saved("hero");
  assert.equal(changed.tagline, tagline);
  assert.equal(changed.navigation.names[first], "꽃 선물");
  assert.ok(changed.hero?.id && changed.hero.id !== original.draft.hero.id);
  assert.deepEqual(changed.projects, original.draft.projects);
  log("reopen");
  await command("/refresh", {});
  await step("hero");
  await exists(field("tagline"));
  assert.equal(await js("return document.querySelector(arguments[0]).value", field("tagline")), tagline);
  assert.deepEqual(await saved("hero"), changed);
  // Resize the real, authenticated editor. Its outer document supplies only
  // the viewport, without overriding any style, request or editor state.
  await command("/url", { url: base + "/examples" });
  await exists(".gx-industry");
  await js(`
    const frame = document.createElement("iframe");
    frame.src = "/dashboard/editor";
    frame.style.cssText = "position:fixed;inset:0;width:1440px;height:900px;z-index:2147483000;border:0";
    frame.id = "qa-size";
    document.body.append(frame);
  `);
  const child = (code, ...args) =>
    js("const w=document.getElementById('qa-size')?.contentWindow; const doc=w?.document;" + code, ...args);
  await until(() => child("return !!doc?.querySelector('.studio[data-slide=hero] .work-canvas')"));
  for (const mode of ["editor", "preview", "ideas"]) {
    if (mode === "preview") {
      await child("doc.querySelector('.work-bar .button').click()");
      await until(() => child("return !!doc.querySelector('.studio[data-full-preview]')"));
    }
    if (mode === "ideas") {
      await js("document.getElementById('qa-size').src='/use-cases'");
      await until(() => child("return !!doc?.querySelector('[data-case=photographer] h3')"));
    } else {
      assert.ok(
        await child("return doc.querySelector('.business-site').textContent.includes(arguments[0])", name),
      );
    }
    for (const [width, height] of sizes) {
      log(mode + " " + width);
      await js(
        "const f=document.getElementById('qa-size'); f.style.width=arguments[0]+'px'; f.style.height=arguments[1]+'px';",
        width,
        height,
      );
      await until(() =>
        child(
          "return w.innerWidth===arguments[0] && w.innerHeight===arguments[1] && doc.fonts.status==='loaded'",
          width,
          height,
        ),
      );
      await delay(350);
      const problems =
        mode === "ideas"
          ? await command("/execute/async", {
              script: `const done=arguments[0], w=document.getElementById("qa-size").contentWindow;
                (${ideaIssues.toString()})(w).then(done, e=>done([e.message]));`,
              args: [],
            })
          : await child("return (" + layoutIssues.toString() + ")(w)");
      if (problems.length) console.error(problems);
      assert.deepEqual(problems, []);
    }
  }
  assert.deepEqual((await read()).draft, changed);
  log("PASS WebKitGTK");
} catch (error) {
  console.error(
    "FAIL WebKitGTK",
    stage,
    error.name,
    error.name === "Error" ? error.message.slice(0, 55) : "",
    error.stack
      .split("\n")
      .filter((s) => s.includes("editor-webkit"))
      .map((s) => s.split("mjs:")[1]?.split(")")[0]),
  );
  process.exitCode = 1;
} finally {
  try {
    if (session) await command("", undefined, "DELETE");
  } finally {
    try {
      await cleanup(user);
    } finally {
      await closeQA();
    }
  }
  console.log("cleaned WebKitGTK");
}
