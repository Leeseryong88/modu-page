export function exampleEditorHref(slug: string, guided=false) {
  return `/dashboard/editor?example=${encodeURIComponent(slug)}${guided?"&guided=1":""}`;
}

export type StartMode = "example" | "industry" | "quick";

// Only a public example key and the chosen entry point travel through sign-in.
// Never pass answers, photos, or an instruction to create/replace a site.
export function startEditorHref(slug: string, mode: StartMode) {
  return exampleEditorHref(slug, true) + "&start=" + mode;
}

export function startModeFromPath(path: string): StartMode | undefined {
  if (!path.startsWith("/dashboard/editor?")) return;
  const query = new URLSearchParams(path.slice(path.indexOf("?") + 1).split("#")[0]);
  if (query.has("setup") || query.getAll("start").length !== 1 ||
      query.getAll("example").length !== 1 || !/^[a-z0-9-]{1,60}$/.test(query.get("example") ?? "")) return;
  const mode = query.get("start");
  if (mode === "quick" || mode === "industry" || mode === "example") return mode;
}

// Only return to this application's dashboard after authentication.
export function authReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return "/dashboard";
  try {
    const url = new URL(value, "https://local.invalid");
    if (url.origin !== "https://local.invalid" || !(url.pathname === "/dashboard" || url.pathname.startsWith("/dashboard/"))) return "/dashboard";
    return url.pathname + url.search + url.hash;
  } catch { return "/dashboard"; }
}
