import * as launcher from "chrome-launcher";
import lighthouse from "lighthouse";
import desktop from "lighthouse/core/config/desktop-config.js";
import { mkdir, writeFile } from "node:fs/promises";
const [stage = "before", port = "3471", slug = "modu-benchmark", count = "3"] = process.argv.slice(2);
if (!/^\d{4,5}$/.test(port) || !/^[a-z0-9-]+$/.test(slug + stage)) throw Error("local only");
const url = "http://127.0.0.1:" + port + "/" + slug;
if (!/^[1-9]\d?$/.test(count)) throw Error("Expected a positive sample count");
if (!(await fetch(url)).ok) throw Error("site missing");
const results = [];
await mkdir(".local/modu-qa", { recursive: true });
const output=process.env.MODU_UX_QA==="1"?".local/modu-qa/regression":"docs/modu-studio";
await mkdir(output, { recursive: true });
for (let i = 0; i < Number(count); i++) {
  for (const device of ["mobile", "desktop"]) {
    const chrome = await launcher.launch({
      chromePath: process.env.CHROME_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      chromeFlags: [
        "--headless",
        "--disable-background-networking",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-component-update",
      ],
    });
    try {
      const { lhr } = await lighthouse(
        url,
        { port: chrome.port, onlyCategories: ["performance"], logLevel: "error" },
        device === "desktop" ? desktop : undefined,
      );
      if (lhr.runtimeError) throw Error(lhr.runtimeError.message);
      const a = lhr.audits,
        ms = (k) => Math.round(a[k].numericValue);
      const reqs = a["network-requests"].details.items;
      const broken = reqs.filter(
        (r) => r.statusCode >= 400 && ["Image", "Script", "Stylesheet", "Document"].includes(r.resourceType),
      );
      const incomplete = broken.filter(
        (r) => !(stage === "before" && new URL(r.url).pathname === "/_vercel/insights/script.js"),
      );
      if (incomplete.length)
        throw Error("Resource failure: " + broken.map((r) => r.url + " " + r.statusCode).join(", "));
      const sum = (t) => reqs.reduce((n, r) => (!t || r.resourceType === t ? n + r.transferSize : n), 0);
      const summary = {
        device,
        run: i + 1,
        score: Math.round(100 * lhr.categories.performance.score),
        LCP: ms("largest-contentful-paint"),
        FCP: ms("first-contentful-paint"),
        CLS: a["cumulative-layout-shift"].numericValue,
        TBT: ms("total-blocking-time"),
        requests: reqs.length,
        JS: sum("Script"),
        CSS: sum("Stylesheet"),
        images: sum("Image"),
        fonts: sum("Font"),
        bytes: sum(),
        version: lhr.lighthouseVersion,
        resourceErrors: broken.map((r) => r.statusCode + " " + new URL(r.url).pathname),
      };
      if (summary.images < 1000) throw Error("No image transferred");
      console.log(summary);
      results.push(summary);
      await writeFile(".local/modu-qa/" + stage + "-" + device + "-" + i + ".json", JSON.stringify(lhr));
    } finally {
      await chrome.kill();
    }
  }
}
await writeFile(output + "/" + stage + "-performance.json", JSON.stringify({ url, results }, null, 2));
