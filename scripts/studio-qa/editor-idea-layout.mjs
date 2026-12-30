// A shared browser-side check for Chromium, Firefox and WebKitGTK.
// The last engine uses a same-origin frame to reproduce narrow viewports.
export async function ideaIssues(view = window) {
  const { document: doc } = view;
  const width = doc.documentElement.clientWidth;
  const issues = [];
  const stories = [...doc.querySelectorAll("main section[data-case]")];
  if (stories.map((s) => s.dataset.case).join() !== "photographer,interior,workshop,portfolio")
    return ["expected four visible stories with the photographer first"];
  if (doc.querySelector("main :is(a,ol,details,[role=tab],[data-idea],[data-guide])"))
    issues.push("old instructions");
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
    if (!photo?.naturalWidth || !photo.alt || photo.clientWidth < Math.min(width * 0.27, 500))
      issues.push(slug + " photo");
    const buttons = story.querySelectorAll('button[aria-haspopup="dialog"]');
    if (slug === "photographer") {
      if (story.querySelector("button,a,[role=button], [tabindex]")) issues.push("hero must be static");
    } else if (buttons.length !== 1 || !buttons[0].contains(photo)) {
      issues.push(slug + " photo trigger");
    }
    for (const el of story.querySelectorAll("button, h1, h2, p")) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.left < -1 || r.right > width + 1 || el.scrollWidth > el.clientWidth + 2)
        issues.push(slug + " " + el.tagName + " clipped");
    }
  }
  if (issues.length) return issues;

  // Exercise image taps in the secondary engines too. Run in the frame's
  // document so the checks also work in WebKitGTK's simulated mobile sizes.
  const initialUrl = view.location.href;
  const dialog = () => doc.querySelector(".site-example-dialog");
  async function waitFor(condition) {
    const end = Date.now() + 4000;
    while (!condition() && Date.now() < end) await new Promise((resolve) => view.setTimeout(resolve, 30));
    return !!condition();
  }
  for (const story of stories) {
    const slug = story.dataset.case;
    const button = story.querySelector("button");
    story.querySelector("img").click();
    if (slug === "photographer") {
      await new Promise((resolve) => view.requestAnimationFrame(resolve));
      if (dialog() || view.location.href !== initialUrl) return ["hero opened a preview"];
      continue;
    }
    if (!(await waitFor(() => dialog()?.querySelector(".business-site.is-preview"))))
      return [slug + " preview did not open"];
    const name = dialog().querySelector("h2")?.lastChild?.textContent;
    if (!name || !button.textContent.includes(name) || button.getAttribute("aria-expanded") !== "true")
      issues.push(slug + " preview mismatch");
    const title = dialog().querySelector(".site-example-dialog-heading h2");
    const note = dialog().querySelector(".site-example-dialog-footer > p");
    if (
      title.scrollWidth > title.clientWidth + 1 ||
      title.querySelector("span").scrollWidth > title.clientWidth + 1
    )
      issues.push(slug + " preview title clipped");
    if (!note || note.clientHeight > parseFloat(view.getComputedStyle(note).lineHeight) + 1)
      issues.push(slug + " preview notice wraps");
    if (slug === "workshop") {
      const event = dialog().querySelector(".event-row");
      if (
        !event?.textContent.includes("예약 가능 · 2명 남음") ||
        !event.querySelector(".booking-links button:disabled")
      )
        issues.push("no read-only workshop slot");
    }
    const body = dialog().querySelector(".site-example-dialog-body");
    if (!body.clientHeight || body.scrollWidth > body.clientWidth + 1) issues.push(slug + " preview clipped");
    dialog().querySelector(".dialog-close").click();
    if (!(await waitFor(() => !dialog() && doc.activeElement === button)))
      return [...issues, slug + " preview close or focus"];
    if (view.location.href !== initialUrl) issues.push(slug + " preview navigation");
  }
  return issues;
}
