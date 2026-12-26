// A production-mode Next build with the same demo project as npm run dev:local.
import { spawn } from "node:child_process";
import { localEnv } from "../local-env.mjs";
const action = process.argv[2] || "start";
const port = localEnv.LOCAL_APP_PORT || "3000";
if (!["build", "start"].includes(action) || !/^\d{4,5}$/.test(port) || localEnv.VERCEL)
  throw Error("Local production build and localhost only");
const args = ["node_modules/next/dist/bin/next", action];
if (action === "start") args.push("--hostname", "127.0.0.1", "--port", port);
const child = spawn(process.execPath, args, {
  env: { ...localEnv, NEXT_TELEMETRY_DISABLED: "1" },
  stdio: "inherit",
  windowsHide: true,
});
process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
child.on("exit", (code) => process.exit(code ?? 1));
