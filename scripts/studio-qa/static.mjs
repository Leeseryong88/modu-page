import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
const from = process.argv[2],
  to = process.argv[3] || "3490";
if (!/^\d{4,5}$/.test(from) || !/^\d{4,5}$/.test(to)) throw Error("Local ports only");
const origin = "http://127.0.0.1:" + from;
const slug = process.argv[4] || "modu-benchmark";
if (!/^[a-z0-9-]{3,30}$/.test(slug)) throw Error("Expected a local site slug");
const path = "/" + slug;
const files = new Map();
const source = await fetch(origin + path, { redirect: "error" });
if (!source.ok) throw Error("Seed the local benchmark first");
const markup = (await source.text())
  .replace(/<script\b[\s\S]*?<\/script>/gi, "")
  .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, "");
function save(key, type, bytes) {
  const compressed = /^text/.test(type);
  files.set(key, {
    headers: { "Content-Type": type, ...(compressed ? { "Content-Encoding": "gzip" } : {}) },
    body: compressed ? gzipSync(bytes) : bytes,
  });
}
save(path, "text/html; charset=utf-8", Buffer.from(markup));
const urls = new Set();
for (const m of markup.matchAll(/(?:href|src|srcset|imagesrcset)="([^"]+)"/gi)) {
  for (const entry of m[1].split(",")) {
    const url = entry.trim().split(" ")[0].replaceAll("&amp;", "&");
    if (
      /^\/(?:_next\/static\/chunks\/[A-Za-z0-9_.~-]+\.css|brand\/mark\.svg)$/i.test(url) ||
      (/^\/api\/media\/[a-z0-9_-]+\/[a-z0-9-]+\?(?:size=(?:compact|thumb|display)&)?site=[a-z0-9-]+$/i.test(url) &&
        new URL(url, origin).searchParams.get("site") === slug)
    )
      urls.add(url);
  }
}
for (const url of urls) {
  const asset = await fetch(origin + url, { redirect: "error", headers: { Accept: "image/avif,image/webp,*/*" } });
  if (!asset.ok) throw Error("Local resource missing");
  save(url, asset.headers.get("content-type"), Buffer.from(await asset.arrayBuffer()));
}
if (![...urls].some((u) => u.includes(".css")) || ![...urls].some((u) => u.includes("media")))
  throw Error("Static resources missing");
createServer((req, res) => {
  const file = files.get(req.url);
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, file.headers);
  res.end(file.body);
}).listen(Number(to), "127.0.0.1", () =>
  console.log("Static HTML and " + urls.size + " assets ready at 127.0.0.1:" + to + path),
);
