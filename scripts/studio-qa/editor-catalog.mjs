// Same choices as the application, shared by the browser and evidence checks.
import { build } from "esbuild";
const bundle = await build({
  platform: "node",
  format: "esm",
  bundle: true,
  write: false,
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      "export { galleryExamples,resolveTemplate } from './src/lib/template-catalog';",
      "export { recipes } from './src/lib/site-recipes';",
      "export { POLICY } from './src/lib/subscription';",
      "export { CONTENT_POLICY } from './src/lib/content-policy';",
      "export { exampleIndustries } from './src/lib/industry-guides';",
      "export { editorSteps,stepTitle } from './src/lib/editor-guide';",
      "export { finishSections } from './src/lib/section-edit';",
      "export { contentSchema,imageIds } from './src/lib/schema';",
      "export { onePage } from './src/lib/editor-slides';",
      "export { menuSections,sectionsFor } from './src/lib/page-model';",
      "export { default as professions } from './src/lib/industry-professions.json';",
    ].join("\n"),
  },
});
export const catalog = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const { galleryExamples, recipes, professions } = catalog;
export const sizes = [
  [320, 640],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
];
export const cases = [
  ...galleryExamples.map((e) => ({ kind: "example", slug: e.slug })),
  ...recipes.map((r) => ({ kind: "industry", title: r.title, specialty: "" })),
  ...Object.entries(professions).flatMap(([title, terms]) =>
    terms.map((specialty) => ({ kind: "industry", title, specialty })),
  ),
  { kind: "custom", specialty: "친환경포장연구소" },
];

// Compare all native viewport sizes plus the simulated desktop preset.
export const previewSizes = [
  ["데스크톱", 1440, 900],
  ["모바일", 390, 844],
  ["모바일", 320, 640],
  ["모바일", 375, 812],
  ["모바일", 430, 932],
  ["태블릿", 768, 1024],
  ["데스크톱", 1024, 768],
  ["데스크톱", 1280, 800],
  ["데스크톱", 1920, 1080],
];

export const olderSites = [
  ...catalog.galleryExamples.map(({ slug }) => ({ slug, mode: "scroll" })),
  { slug: "trainer", mode: "tabs" },
  { slug: "workshop", mode: "tabs" },
  { slug: "cafe", mode: "scroll", specialty: "카페" },
  { slug: "trainer", mode: "tabs", specialty: "퍼스널 트레이너" },
];
