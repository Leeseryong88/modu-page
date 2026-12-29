// Measure the actual visitor document in both browser contexts.
export async function geometry(page) {
  await page.evaluate(async () => {
    for (const img of document.querySelectorAll(".business-site img")) img.loading = "eager";
    await document.fonts.ready;
    // Allow responsive srcset selection for the new viewport to run before
    // decoding. decode() rejects when a request is replaced during a resize.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".business-site img")].every((img) => img.complete),
  );
  await page.evaluate(async () => {
    const images = document.querySelectorAll(".business-site img");
    await Promise.all(
      [...images].map(async (img, i) => {
        if (!img.currentSrc || !img.naturalWidth || !img.naturalHeight)
          throw new Error("Unloaded image " + i + " at " + innerWidth);
        await img.decode();
      }),
    );
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  return page.locator(".business-site").evaluate((site) => {
    const origin = site.getBoundingClientRect();
    const selector =
      ".fo-header,.fo-brand,.fo-header nav a,[data-part],h1,h2,h3,.pc-role,.pc-tagline,.business-tagline,.fo-photo,img,.pc-more>*,.fo-footer";
    return [...site.querySelectorAll(selector)]
      .filter((e) => e.getClientRects().length)
      .map((e) => {
        const box = e.getBoundingClientRect();
        const css = getComputedStyle(e);
        return {
          asset: e.dataset.part || e.dataset.path || e.classList[0] || e.localName,
          layout: [box.left - origin.left, box.top - origin.top, box.width, box.height].map(Math.round),
          typography: [
            css.fontFamily,
            css.fontSize,
            css.lineHeight,
            css.fontWeight,
            css.textAlign,
            css.letterSpacing,
          ],
          paint: [css.color, css.backgroundColor, css.borderRadius, css.objectFit, css.objectPosition],
          copy: e.matches("h1,h2,h3,nav a,.pc-tagline,.pc-role,.business-tagline,.pc-more>*")
            ? e.textContent.trim()
            : "",
        };
      });
  });
}

export function differences(a, b) {
  const issues = [];
  if (a.length !== b.length) issues.push("visible elements " + a.length + " / " + b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const keys = ["asset", "copy", "typography", "paint"].filter(
      (k) => JSON.stringify(a[i][k]) !== JSON.stringify(b[i][k]),
    );
    const pixels = a[i].layout.map((n, j) => b[i].layout[j] - n);
    if (pixels.some((n) => Math.abs(n) > 1)) keys.push("layout " + pixels.join(","));
    if (keys.length) issues.push([i, a[i].asset, keys]);
  }
  return issues;
}
