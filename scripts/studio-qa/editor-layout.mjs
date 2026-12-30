// Run this in the actual document with no Node dependencies. A parent
// WebDriver test can measure the contents of a same-origin frame as well.
export function layoutIssues(view = window) {
  const { document, innerWidth, innerHeight } = view;
  const failures = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) failures.push("page");
  const hosts =
    ".assembly-header,.editor-sidebar,.sidebar-body,.work-bar,.work-canvas,.business-site,.gs-rail,.gs-head,.gs-bottom,.gm-name,.gs-review,.publication-body,.publication-settings,.publication-footer,.ts-start,.dialog-content,.cg-picker";
  for (const el of document.querySelectorAll(hosts)) {
    if (el.clientWidth < 1 || el.closest(".go-sheet") || el.scrollWidth <= el.clientWidth + 2) continue;
    failures.push(el.className + " " + el.scrollWidth + ">" + el.clientWidth);
  }
  for (const el of document.querySelectorAll(
    ".assembly-header button,.work-bar button,.gs-bottom button,.work-canvas,.gs-head button",
  )) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)
      failures.push(el.className + " clipped");
  }
  return failures;
}
