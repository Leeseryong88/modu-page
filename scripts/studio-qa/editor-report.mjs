// Verify the whole run before exporting the non-sensitive scenario ledger.
// Repeated runs, stale reports, missing entries and screenshots are not passes.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { cases, catalog, sizes, previewSizes, olderSites } from "./editor-catalog.mjs";

const run = process.env.QA_RUN;
assert.match(run, /^[a-z0-9-]{1,30}$/);
const file = (kind) => ".local/modu-qa/editor/" + run + "-" + kind;
const read = async (kind) =>
  (await readFile(file(kind + ".jsonl"), "utf8"))
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
    .sort((a, b) => a.index - b.index);
const rows = await read("redesign");
const parity = await read("parity");
const publicChecks = await read("publication");
const templates = cases.filter((c) => c.kind === "example" || (c.kind === "industry" && !c.specialty));
assert.equal(publicChecks.length, templates.length);
for (const [index, choice] of templates.entries()) {
  const row = publicChecks[index];
  assert.equal(row.index, index);
  assert.equal(row.label, choice.slug || choice.title);
  assert.equal(row.pass, true);
  assert.equal(row.cleaned, true);
  assert.deepEqual(
    row.widths,
    sizes.map(([width]) => width),
  );
}
// A serverless runtime only ships traced files. Ensure each catalog image
// is present in the build manifest for the start route.
const manifest = resolve(
  process.env.NEXT_DIST_DIR || ".next-sidebar",
  "server/app/api/site/start/route.js.nft.json",
);
const traced = new Set(
  JSON.parse(await readFile(manifest, "utf8")).files.map((path) => resolve(dirname(manifest), path)),
);
const images = new Set(
  cases.flatMap((choice) => {
    const e = catalog.resolveTemplate(choice);
    return catalog.imageIds(e.content).map((id) => e.imageSources[id]);
  }),
);
for (const asset of images)
  assert.ok(traced.has(resolve("public" + asset)), "Asset missing from build: " + asset);
assert.ok(cases.length >= 100);
assert.equal(rows.length, cases.length);
assert.equal(parity.length, catalog.galleryExamples.length);
const headings = [
  "회차",
  "경로",
  "선택",
  "연결 업종",
  "화면 너비",
  "화면 높이",
  "첫 슬라이드 열기(ms)",
  "원본 사진 비교",
  "사진 업로드",
  "본문 편집 순서",
  "저장 후 수정 번호",
  "제작과 복원",
  "정리",
];
const list = [headings];
const summary = {
  creations: 0,
  sourceImages: 0,
  uploaded: 0,
  sections: 0,
  verifiedViews: 0,
  comparedElements: 0,
  localPublications: publicChecks.length,
  publicViews: publicChecks.reduce((total, row) => total + row.widths.length, 0),
  requiredAssets: images.size,
};
const byWidth = new Map(sizes.map(([width]) => [width, 0]));
for (const [i, choice] of cases.entries()) {
  const row = rows[i];
  assert.equal(row.index, i);
  assert.deepEqual(row.choice, choice);
  assert.deepEqual(row.viewport, sizes[i % sizes.length]);
  assert.equal(row.stage, "complete");
  assert.equal(row.pass, true);
  assert.equal(row.cleaned, true);
  assert.ok(row.revision > 1);
  assert.ok(Number.isInteger(row.openMs) && row.openMs > 0);
  const model = catalog.resolveTemplate(choice);
  assert.ok(model);
  assert.equal(row.originalPhotos, catalog.imageIds(model.content).length);
  assert.deepEqual(row.sections, catalog.editorSteps(model.content).slice(3, -1));
  assert.ok(row.uploads >= 3);
  const [width, height] = row.viewport;
  byWidth.set(width, byWidth.get(width) + 1);
  const example = choice.kind === "example";
  const type = example ? "예시" : choice.kind === "custom" ? "직접 입력" : choice.specialty ? "직업" : "업종";
  list.push([
    i + 1,
    type,
    example ? model.content.name : choice.specialty || choice.title,
    example ? catalog.exampleIndustries[choice.slug] : choice.title || "직접 입력",
    width,
    height,
    row.openMs,
    row.originalPhotos,
    row.uploads,
    row.sections.map((key) => catalog.stepTitle(model.content, key)).join(" → "),
    row.revision,
    "통과",
    "확인",
  ]);
  summary.creations++;
  summary.sourceImages += row.originalPhotos;
  summary.uploaded += row.uploads;
  summary.sections += row.sections.length;
}
for (const [i, example] of catalog.galleryExamples.entries()) {
  const row = parity[i];
  assert.equal(row.index, i);
  assert.equal(row.cleaned, true);
  assert.deepEqual(row.interaction, { pass: true, motion: example.content.subtleMotion ? "soft" : "off" });
  assert.deepEqual(
    row.results.map((r) => r.width),
    previewSizes.map(([, width]) => width),
  );
  for (const check of row.results) {
    assert.equal(check.index, i);
    assert.equal(check.slug, example.slug);
    assert.deepEqual(check.issues, []);
    assert.ok(check.count > 0);
    summary.verifiedViews++;
    summary.comparedElements += check.count;
  }
}
assert.ok([...byWidth.values()].every((n) => n > 0));
function encode(value) {
  const cell = String(value);
  assert.doesNotMatch(cell, /^[=+\-@\r\n\t]/);
  return /[,"\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell;
}
const grouped = [
  [
    "구분",
    "선택",
    "원본 사진 비교",
    "제작·저장·복원",
    "추가 직업명 제작 수",
    "로컬 공개·정리",
    "방문자 화면 너비",
    "예시와 미리보기 비교 너비",
    "비교 요소 수",
    "애니메이션 설정·사진 확대 및 이동",
  ],
];
for (const [index, choice] of templates.entries()) {
  const example = choice.kind === "example";
  const checks = publicChecks[index];
  const applied = rows.filter(
    ({ choice: c }) => c.kind === "industry" && c.title === choice.title && c.specialty,
  ).length;
  const pair = example ? parity[index] : undefined;
  grouped.push([
    example ? "예시" : "업종",
    example ? catalog.galleryExamples[index].content.name + " (" + choice.slug + ")" : choice.title,
    rows[index].originalPhotos,
    "통과",
    example ? "" : applied,
    "통과",
    checks.widths.join(" · "),
    pair?.results.map((r) => r.width).join(" · ") ?? "",
    pair?.results.reduce((count, r) => count + r.count, 0) ?? "",
    pair?.interaction.pass ? "통과" : "",
  ]);
}
const exports = [
  ["results.csv", list],
  ["templates.csv", grouped],
];
if (process.env.QA_BASELINE === "1") {
  const old = await read("compatibility");
  assert.equal(old.length, olderSites.length);
  const legacy = [
    [
      "이전 홈페이지",
      "페이지 구성",
      "이전 사전 질문 사용",
      "대조한 화면 너비",
      "비교 요소 수",
      "추가 메뉴 이동",
      "메뉴 이동 후 비교 요소 수",
      "공개본과 비공개 수정본 확인",
      "정리",
    ],
  ];
  for (const [index, expected] of olderSites.entries()) {
    const item = old[index];
    assert.equal(item.index, index);
    assert.deepEqual(item.profile, expected);
    assert.equal(item.passed, true);
    assert.equal(item.cleaned, true);
    assert.deepEqual(
      item.results.map((r) => r.width),
      sizes.map(([width]) => width),
    );
    for (const result of item.results) {
      assert.ok(result.count > 0);
      assert.deepEqual(result.issues, []);
    }
    assert.equal(item.tabs.length > 0, expected.mode === "tabs");
    assert.equal(new Set(item.tabs.map((t) => t.id)).size, item.tabs.length);
    assert.ok(item.tabs.every((t) => t.count > 0));
    legacy.push([
      expected.slug,
      expected.mode === "tabs" ? "여러 페이지" : "한 페이지",
      expected.specialty ? "사용" : "미사용",
      item.results.map((r) => r.width).join(" · "),
      item.results.reduce((s, t) => s + t.count, 0),
      item.tabs.length,
      item.tabs.reduce((s, t) => s + t.count, 0),
      "통과",
      "확인",
    ]);
  }
  exports.push(["legacy.csv", legacy]);
  const sumColumn = (index) => legacy.slice(1).reduce((total, row) => total + row[index], 0);
  console.log(
    "Existing publications",
    old.length,
    old.length * sizes.length,
    "views",
    sumColumn(4),
    "elements",
    sumColumn(5),
    "tabs",
    sumColumn(6),
    "tab elements",
  );
}
for (const [name, table] of exports) {
  await writeFile(file(name), table.map((row) => row.map(encode).join(",")).join("\n") + "\n");
}
const durations = rows.map((row) => row.openMs).sort((a, b) => a - b);
const percentile = (rank) => durations[Math.ceil(rank * durations.length) - 1];
console.log("Creation evidence", summary, "by viewport", Object.fromEntries(byWidth));
console.log("Local opening time (ms)", {
  p50: percentile(0.5),
  p95: percentile(0.95),
  max: durations.at(-1),
});
