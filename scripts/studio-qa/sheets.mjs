import sharp from "sharp";
const out = process.env.MODU_UX_QA === "1" ? ".local/modu-qa/regression/" : "docs/modu-studio/",
  scratch = ".local/modu-qa/";
const themes = ["cinema", "ocean", "studio", "motion", "press", "bloom", "archive", "noir"];
async function contact(name, files, w, cols, pad = 10, tracked = false) {
  const shots = await Promise.all(
    files.map(async (file) =>
      sharp(file.startsWith("_") ? scratch + file + ".jpg" : out + file + ".jpg")
        .resize(w)
        .toBuffer({ resolveWithObject: true }),
    ),
  );
  const tops = [];
  let height = pad;
  for (let i = 0; i < shots.length; i += cols) {
    tops.push(height);
    height += Math.max(...shots.slice(i, i + cols).map((s) => s.info.height)) + pad;
  }
  const montage = shots.map(({ data }, i) => ({
    input: data,
    left: pad + (w + pad) * (i % cols),
    top: tops[Math.floor(i / cols)],
  }));
  await sharp({
    create: {
      width: cols * (w + pad) + pad,
      height,
      channels: 3,
      background: "#e8ebed",
    },
  })
    .composite(montage)
    .jpeg({ quality: 90 })
    .toFile((tracked ? out : scratch + "_") + name + ".jpg");
}
const prefix = themes.map((theme) => "design-" + theme);
await contact(
  "preview-compare",
  themes.flatMap((t) => ["_preview-" + t, "_published-" + t]),
  670,
  2,
  12,
  true,
);
await contact(
  "preview-mobile-compare",
  themes.flatMap((t) => ["_preview-mobile-" + t, "_published-mobile-" + t]),
  320,
  2,
  10,
  true,
);
for (const [suffix, name, w, cols] of [
  ["", "desktop", 640, 2],
  ["-mobile", "mobile", 310, 4],
  ["-full", "desktop-full", 218, 4],
  ["-mobile-full", "mobile-full", 120, 4],
]) {
  await contact(
    "compare-" + name,
    prefix.map((p) => p + suffix),
    w,
    cols,
    10,
    true,
  );
}
for (const w of [320, 375, 430, 768, 1024, 1920])
  await contact(
    "compare-" + w,
    themes.map((t) => "_" + t + w),
    w < 600 ? 260 : 420,
    w <= 768 ? 4 : 2,
  );
await contact(
  "responsive-editor-mobile",
  [320, 375, 390, 430].map((w) => "_editor-" + w),
  300,
  4,
  10,
  true,
);
await contact(
  "responsive-editor-desktop",
  [768, 1024, 1440, 1920].map((w) => "_editor-" + w),
  560,
  2,
  10,
  true,
);
if (process.env.MODU_UX_QA === "1") {
  await contact("before-after-editor", ["prior-editor", "guided-1440-editor"], 720, 2, 10, true);
  await contact("before-after-mobile", ["prior-field", "guided-390-single"], 370, 2, 10, true);
  await contact("before-after-start", ["prior-start", "guided-1440-quick"], 720, 2, 10, true);
  for (const stage of ["start", "guide", "map", "review"]) {
    await contact(
      "responsive-" + stage,
      [320, 375, 390, 430].map((w) => "tour-" + stage + "-" + w),
      300,
      4,
      10,
      true,
    );
    await contact(
      "responsive-wide-" + stage,
      [768, 1024, 1440, 1920].map((w) => "tour-" + stage + "-" + w),
      520,
      2,
      10,
      true,
    );
  }
} else {
  await contact("before-after-editor", ["before-editor", "after-editor"], 720, 2, 10, true);
  await contact("before-after-mobile", ["before-mobile", "after-mobile-typing"], 370, 2, 10, true);
}
await contact("legacy-compare", ["legacy-before", "legacy-after"], 660, 2, 10, true);
await contact("browser-compare", ["cross-firefox-390", "cross-webkit-390"], 345, 2, 10, true);
await contact(
  "no-photo-mobile",
  themes.map((t) => "_text-" + t + 320),
  245,
  4,
  10,
  true,
);
await contact(
  "no-photo-desktop",
  themes.map((t) => "_text-" + t + 1440),
  430,
  2,
  10,
  true,
);
