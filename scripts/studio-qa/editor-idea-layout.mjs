// A shared browser-side check for Chromium, Firefox and WebKitGTK.
// The last engine uses a same-origin frame to reproduce narrow viewports.
export async function ideaIssues(view = window) {
  const { document: doc } = view;
  const width = doc.documentElement.clientWidth;
  const issues = [];
  const stories = [...doc.querySelectorAll("main section[data-case]")];
  if (stories.map((s) => s.dataset.case).join() !== "photographer,interior,workshop,portfolio")
    return ["expected four visible stories with the photographer first"];
  if (doc.querySelector("main :is(ol,details,[role=tab],[data-idea])")) issues.push("old instructions");
  // Loading is deferred below the fold. Check actual decoded photos as well as headings.
  for (const img of doc.querySelectorAll("main img")) img.loading = "eager";
  await Promise.all([...doc.querySelectorAll("main img")].map((img) => img.decode()));
  await doc.fonts.ready;
  if (doc.documentElement.scrollWidth > width + 1) issues.push("page width");
  let bottom = -Infinity;
  for (const story of stories) {
    const slug = story.dataset.case;
    const box = story.getBoundingClientRect();
    if (!box.height || box.top < bottom - 1) issues.push(slug + " overlap");
    bottom = box.bottom;
    const title = story.querySelector("h1,h2");
    const lines = title.offsetHeight / parseFloat(view.getComputedStyle(title).lineHeight);
    if (Math.round(lines) !== 2) issues.push(slug + " heading lines " + Math.round(lines));
    const photo = story.querySelector("img");
    if (!photo?.naturalWidth || !photo.alt || photo.clientWidth < width * 0.27) issues.push(slug + " photo");
    const start = story.querySelector("a[data-guide=example]");
    const preview = story.querySelector('a[aria-label][href="/examples/' + slug + '"]');
    if (
      !start ||
      !preview ||
      Math.abs(start.getBoundingClientRect().top - preview.getBoundingClientRect().top) > 6
    )
      issues.push(slug + " actions");
    for (const el of story.querySelectorAll("a, h1, h2, p")) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.left < -1 || r.right > width + 1 || el.scrollWidth > el.clientWidth + 2)
        issues.push(slug + " " + el.tagName + " clipped");
    }
  }
  return issues;
}
