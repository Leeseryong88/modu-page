// One reproducible, disposable browser run. No user-specified base URL,
// Firebase project, bucket, test account or shell command is accepted.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { resolve } from "node:path";

const args = process.argv.slice(2);
assert.ok(args.every((v) => ["--cloud", "--inside"].includes(v)));
if (process.env.VERCEL) throw new Error("Use a local workspace.");
const cloud = args.includes("--cloud") || process.env.MODU_CLOUD_EMULATORS === "1";
const port = "3487";
const run = process.env.QA_RUN || "local-" + Date.now().toString(36);
assert.match(run, /^[a-z0-9-]{1,30}$/);
const env = {
  ...process.env,
  LOCAL_APP_PORT: port,
  PORT: port,
  MODU_UX_QA: "1",
  MODU_ADMIN_UIDS: "ops-local-demo-admin",
  MODU_CLOUD_EMULATORS: cloud ? "1" : "0",
  QA_RUN: run,
  QA_WORKERS: process.env.QA_WORKERS || "3",
  NEXT_DIST_DIR: ".next-sidebar",
  NEXT_TELEMETRY_DISABLED: "1",
  ENGINE: process.env.ENGINE || (existsSync("/usr/bin/chromium") ? "chromium" : "msedge"),
};
delete env.QA_WIDTH_INDEX;
delete env.QA_SHOTS;
const scripts = "scripts/studio-qa/";
async function command(argv, extra = {}) {
  const child = spawn(process.execPath, argv, {
    env: { ...env, ...extra },
    stdio: "inherit",
    windowsHide: true,
  });
  const [code] = await once(child, "exit");
  if (code !== 0) throw new Error(argv[0] + " failed (" + code + ")");
}

async function runWithServer() {
  assert.equal(env.FIRESTORE_EMULATOR_HOST, cloud ? "127.0.0.1:8180" : "127.0.0.1:8080");
  assert.equal(env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
  assert.equal(env.FIREBASE_STORAGE_EMULATOR_HOST, "127.0.0.1:9199");
  const api = spawn(process.execPath, [scripts + "serve.mjs", "start"], { env, stdio: "inherit" });
  const closed = once(api, "exit");
  try {
    const url = "http://127.0.0.1:" + port + "/examples";
    const until = Date.now() + 60000;
    while (true) {
      if (api.exitCode !== null || Date.now() > until) throw new Error("Local editor server not ready");
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(4000) }).catch(
        () => null,
      );
      if (response?.ok) {
        await response.body?.cancel();
        break;
      }
      await pause(350);
    }
    const failed = [];
    async function check(suites) {
      for (const suite of suites) {
        try {
          await command([scripts + "editor-" + suite + ".mjs"], {
            QA_RUN: run + "-" + suite,
            ...(suite === "stability" && { QA_SHOW_SCROLLBARS: "1" }),
          });
        } catch (e) {
          failed.push(suite);
          console.error(e.message);
        }
      }
    }
    const editor = [
      "network",
      "redesign",
      "entry",
      "making",
      "site-ideas",
      "direct",
      "slides",
      "reorder",
      "slide-types",
      "calendar",
      "cover",
      "removal",
      "permanent",
      "delayed-save",
      "save-press",
      "free",
      "objects",
      "free-resize",
      "drop",
      "publication-modal",
      "sample-location",
      "billing",
      "pricing",
      "card-registration",
      "dashboard",
      "versions",
      "sns",
      "home-delete",
      "operations",
      "support",
      "google-auth",
      "inquiry",
      "safety",
      "receipt",
      "compare",
      "gallery",
      "course",
      "linked",
      "desktop-menu",
      "highlights",
      "touch",
      "keyboard",
      "rotation",
      "resize",
      "stability",
      "visitor",
      "schedule",
      "schedule-access",
      "bookings",
    ];
    // Comparisons use separate processes and accounts. Wait for both groups
    // before publishing in bulk or checking for orphaned emulator data.
    const comparisons = ["parity", ...(env.QA_BASELINE === "1" ? ["compatibility"] : [])];
    if (env.QA_PARALLEL_COMPARE === "1") {
      await Promise.all([check(editor), check(comparisons)]);
    } else {
      await check([...editor, ...comparisons]);
    }
    await check([
      "publication",
      "accessibility",
      "evidence",
      ...(env.QA_FIREFOX ? ["firefox"] : []),
      ...(env.QA_WEBKIT === "1" ? ["webkit"] : []),
      "cleanup",
      "empty",
    ]);
    assert.deepEqual(failed, [], "Failed suites: " + failed.join(", "));
    await command([scripts + "editor-report.mjs"]);
  } finally {
    if (api.exitCode === null) api.kill("SIGTERM");
    await closed;
  }
}

if (args.includes("--inside")) await runWithServer();
else {
  assert.ok(existsSync(scripts + "node_modules/playwright"), "Install scripts/studio-qa dependencies first");
  const report = resolve(".local/modu-qa/editor", run + "-redesign.jsonl");
  assert.ok(!existsSync(report), "Use a new run name");
  const testPort = createServer();
  testPort.listen(Number(port), "127.0.0.1");
  await once(testPort, "listening");
  testPort.close();
  await once(testPort, "close");
  console.log("Editor evidence", report);
  await command([scripts + "serve.mjs", "build"]);
  // Firebase Storage's emulator uses a single folder under the OS temp
  // directory even across project IDs and ports. Isolate photos for this
  // run so a second emulator exiting cannot discard this run's uploads.
  const temp = await mkdtemp(resolve(tmpdir(), "modu-qa-"));
  try {
    await command(
      [
        "node_modules/firebase-tools/lib/bin/firebase.js",
        "emulators:exec",
        "--non-interactive",
        "--config",
        cloud ? "firebase.cloud.json" : "firebase.json",
        "--project",
        "demo-woori",
        "--only",
        "auth,firestore,storage",
        "node scripts/studio-qa/run-editor.mjs --inside",
      ],
      { TMPDIR: temp, TEMP: temp, TMP: temp },
    );
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
