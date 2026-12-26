import { spawn } from "node:child_process";
import { localEnv } from "./local-env.mjs";
// Next 16.4.6 serves the Turbopack Pages dev manifest as JSON even when
// requested by a script tag. Keep nosniff and use the Webpack dev runtime.
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", process.env.LOCAL_APP_PORT || "3000"], { env: localEnv, stdio: "inherit", windowsHide: true });
process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
child.on("exit", code => process.exit(code || 0));
