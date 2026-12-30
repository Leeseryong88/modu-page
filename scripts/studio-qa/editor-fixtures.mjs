// Run from the repository root. Nothing here accepts a remote app, project or bucket.
import { readFile, mkdir, readdir } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
import { catalog } from "./editor-catalog.mjs";
export { catalog, cases, sizes } from "./editor-catalog.mjs";
import { mockIframeTransport } from "./editor-popup.mjs";
import { localEnv } from "../local-env.mjs";

if (
  localEnv.VERCEL ||
  localEnv.MODU_UX_QA !== "1" ||
  localEnv.FIREBASE_PROJECT_ID !== "demo-woori" ||
  localEnv.FIREBASE_STORAGE_BUCKET !== "demo-woori.appspot.com" ||
  localEnv.NEXT_PUBLIC_USE_FIREBASE_EMULATORS !== "true" ||
  !/^127\.0\.0\.1:(8080|8180)$/.test(localEnv.FIRESTORE_EMULATOR_HOST) ||
  localEnv.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
  localEnv.FIREBASE_STORAGE_EMULATOR_HOST !== "127.0.0.1:9199" ||
  !/^\d{4,5}$/.test(localEnv.LOCAL_APP_PORT) ||
  localEnv.PORT !== localEnv.LOCAL_APP_PORT
)
  throw new Error("Use the local demo project, matching localhost ports and MODU_UX_QA=1.");

Object.assign(process.env, localEnv);
const [{ initializeApp, deleteApp }, { getFirestore }, { getAuth }, { getStorage }, session] =
  await Promise.all([
    import("firebase-admin/app"),
    import("firebase-admin/firestore"),
    import("firebase-admin/auth"),
    import("firebase-admin/storage"),
    import("./session.mjs"),
  ]);
export const { browser, engine, base } = session;
assert.equal(base, localEnv.NEXT_PUBLIC_SITE_URL);
const admin = initializeApp(
  { projectId: "demo-woori", storageBucket: "demo-woori.appspot.com" },
  "editor-qa",
);
export const db = getFirestore(admin);
export const auth = getAuth(admin);
export const bucket = getStorage(admin).bucket();

export const photos = (await readdir("public/images/industries"))
  .filter((f) => f.endsWith(".webp"))
  .sort()
  .map((f) => "public/images/industries/" + f);
export const out = ".local/modu-qa/editor";
await mkdir(out, { recursive: true });

export async function contextAt([width, height], storageState, deviceScaleFactor = 1) {
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    deviceScaleFactor,
    isMobile: engine !== "firefox" && width < 600,
    hasTouch: width <= 768,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    storageState,
  });
  // Let Playwright deliver local requests itself. A catch-all continue()
  // can handle the same request twice while a one-shot page mock expires.
  // All other origins stay blocked unless a local mock fulfils them first.
  await context.route(
    (url) => url.origin !== base && url.origin !== "http://127.0.0.1:9099",
    (route) => route.abort(),
  );
  await mockIframeTransport(context, base);
  context.setDefaultTimeout(16000);
  context.setDefaultNavigationTimeout(45000);
  return context;
}

export function identity() {
  return { email: "editor-qa-" + crypto.randomUUID() + "@example.test", password: crypto.randomUUID() };
}

export async function authenticate(p, user, signup = true) {
  if (signup) {
    await p.getByRole("link", { name: "회원가입", exact: true }).click();
    await p.waitForURL((url) => url.pathname === "/signup");
  }
  assert.match(user.email, /^editor-qa-[0-9a-f-]{36}@example\.test$/);
  await p.locator(".google-auth-button:enabled").waitFor();
  await session.chooseGoogleAccount(p, user.email.split("@")[0]);
  if (signup) {
    await p.locator(".mp-consent").waitFor();
    const required = p.locator(".mp-consent input");
    assert.ok((await required.count()) > 0);
    for (const option of await required.all()) await option.check();
    await p.locator(".mp-consent .mp-primary").click();
  }
}

export async function begin(p, choice, user, progress = () => {}) {
  const example = choice.kind === "example";
  progress("select");
  await p.goto(example ? "/examples/" + choice.slug : "/examples", { waitUntil: "domcontentloaded" });
  await p.locator(example ? ".example-use" : ".gx-industry").click();
  progress("login");
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url() === base + "/api/site/start", { timeout: 80000 }),
    (async () => {
      await authenticate(p, user);
      progress("confirm");
      if (example) return;
      const term = choice.specialty || choice.title;
      await p.locator(".cg-search input").fill(term);
      await p
        .locator(
          choice.kind === "custom"
            ? ".cg-picker footer [data-custom]"
            : '[data-template="' + choice.title + '"]',
        )
        .click();
    })(),
  ]);
  assert.equal(response.status(), 200, "Template request failed (" + response.status() + ")");
  const site = await response.json();
  const request = response.request().postDataJSON();
  assert.deepEqual(
    request.template,
    choice.kind === "industry" ? { ...choice, specialty: choice.specialty || choice.title } : choice,
  );
  assert.equal(site.revision, 1);
  assert.equal(site.status, "draft");
  assert.equal(site.published, null);
  assert.equal(site.guide.current, "hero");
  assert.equal(site.guide.mode, "free");
  await p.locator('.studio[data-slide="hero"] .work-canvas .fo-selected[data-part="hero"]').waitFor();
  assert.equal(new URL(p.url()).search, "");
  assert.equal(await p.locator(".ts-decision,.mode-slider,.gs-toggle,[data-guided],.gs-skip").count(), 0);
  return site;
}

export async function compareSource(site, choice) {
  const expected = catalog.resolveTemplate(choice);
  const original = catalog.contentSchema.parse(expected.content);
  const actual = structuredClone(site.draft);
  assert.deepEqual(site.exampleOrigin.baseline, actual);
  const photos = catalog.imageIds(original);
  const copies = catalog.imageIds(actual);
  assert.equal(copies.length, photos.length);
  const replace = new Map(copies.map((id, i) => [id, photos[i]]));
  for (const key of ["services", "projects", "schedule"]) {
    if (key === "schedule" && !original.schedule) continue;
    assert.equal(original[key].length, actual[key].length);
    actual[key].forEach((row, i) => {
      assert.notEqual(row.id, original[key][i].id);
      replace.set(row.id, original[key][i].id);
    });
  }
  // All differences besides newly allocated media and row IDs are failures.
  const normalized = JSON.parse(JSON.stringify(actual, (_, v) => replace.get(v) ?? v));
  assert.deepEqual(normalized, original);
  for (let i = 0; i < copies.length; i++) {
    const [copied] = await bucket.file("users/" + site.ownerId + "/media/" + copies[i]).download();
    const input = await readFile("public" + expected.imageSources[photos[i]]);
    assert.ok(input.equals(copied), "Photo " + i + " changed at creation");
  }
  return copies.length;
}

export async function closeQA() {
  await browser.close();
  await deleteApp(admin);
}

// Only list/delete test media after the app and account guards above and
// below. A reset can arrive after the emulator has already deleted a file.
// Retry only that idempotent operation, never an application assertion.
async function storageRequest(operation) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (error.code !== "ECONNRESET" || attempt >= 3) throw error;
      console.warn("Storage emulator connection reset during cleanup, retry", attempt);
      await pause(150 * attempt);
    }
  }
}

async function clearTestPhotos(uid) {
  const prefix = "users/" + uid + "/media/";
  const list = () => storageRequest(() => bucket.getFiles({ prefix }));
  const [files] = await list();
  assert.ok(files.every((file) => file.name.startsWith(prefix)));
  for (let i = 0; i < files.length; i += 4) {
    const batch = files.slice(i, i + 4);
    const results = await Promise.allSettled(
      batch.map((file) => storageRequest(() => file.delete({ ignoreNotFound: true }))),
    );
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
    }
  }
  const [remaining] = await list();
  assert.equal(remaining.length, 0);
}

// Only a just-created, per-scenario account and its own documents/media.
// Use the emulator as an independent check on what made it past the browser.
export async function cleanup(user) {
  assert.match(user.email, /^editor-qa-[0-9a-f-]{36}@example\.test$/);
  const account = await auth.getUserByEmail(user.email).catch((e) => {
    if (e.code !== "auth/user-not-found") throw e;
  });
  if (!account) return;
  assert.equal(account.email, user.email);
  const { uid } = account;
  assert.match(uid, /^[a-zA-Z0-9_-]+$/);
  const site = db.doc("sites/" + uid);
  const siteData = (await site.get()).data();
  const refs = [site, db.doc("agreements/" + uid), db.doc("subscriptions/" + uid)];
  const bookings = db.doc("bookingBoxes/" + uid);
  if ((await bookings.get()).exists) refs.push(bookings);
  if (siteData?.slug) {
    for (const collection of ["publicSites", "slugs"]) {
      const ref = db.doc(collection + "/" + siteData.slug);
      const doc = await ref.get();
      if (doc.exists) {
        assert.equal(doc.data().ownerId, uid);
        refs.push(ref);
      }
    }
  }
  // Keep the account and its ownership references until photo cleanup is verified.
  await clearTestPhotos(uid);
  await Promise.all(refs.map((ref) => db.recursiveDelete(ref)));
  for (const doc of await db.getAll(...refs)) assert.equal(doc.exists, false);
  for (const path of ["media", "versions"])
    assert.equal((await site.collection(path).limit(1).get()).empty, true);
  await auth.deleteUser(uid);
  await assert.rejects(auth.getUser(uid), (e) => e.code === "auth/user-not-found");
}
