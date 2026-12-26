import { basename } from "node:path";

// Only during next build. Everything in this directory is immutable, public,
// content-addressed and independent of the page data and the owner session.
export async function buildVisitor() {
  const { build } = await import("esbuild");
  const { metafile } = await build({
    entryPoints: {
      activate: "src/visitor/activate.tsx",
      original: "node_modules/@fontsource-variable/noto-sans-kr/index.css",
    },
    outdir: "public/modu-visitor",
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    splitting: true,
    minify: true,
    metafile: true,
    entryNames: "[name]-[hash]",
    chunkNames: "chunk-[hash]",
    assetNames: "[name]-[hash]",
    loader: { ".woff2": "file" },
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify(
        process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
      ),
    },
  });
  // The public client must not acquire the owner's session, Next router,
  // uploader or dashboard code through an innocent-looking shared import.
  const ownerImport = Object.keys(metafile.inputs).find((file) =>
    /^(?:node_modules\/(?:@?firebase|firebase-admin|next)\/|src\/(?:hooks\/use-draft-save|components\/(?:editor|site-builder)|lib\/(?:server\/|firebase-client|upload-image|api-client)))/.test(
      file,
    ),
  );
  if (ownerImport) throw Error("Unexpected public client import: " + ownerImport);
  const outputs = Object.entries(metafile.outputs);
  const entry = outputs.find(([, output]) => output.entryPoint === "src/visitor/activate.tsx");
  const css = outputs.find(([file]) => /original-[\w-]+\.css$/.test(file));
  if (!entry || !css) throw Error("Missing public site assets");
  const url = (file) => "/modu-visitor/" + basename(file);
  return {
    script: url(entry[0]),
    font: url(css[0]),
    imports: entry[1].imports.filter(({ kind }) => kind === "import-statement").map(({ path }) => url(path)),
  };
}
