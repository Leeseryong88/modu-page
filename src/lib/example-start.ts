// The URL can be pasted or prefetched. Only a choice made in this tab may
// open a template automatically after sign-in and consent.
const key = "ismypage:example-start";
const lifetime = 30 * 60_000;
type Choice = { slug: string; owner: string | null; at: number };
let fallback: Choice | undefined;

export function clearExampleStart() {
  fallback = undefined;
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage can be disabled in embedded browsers.
  }
}

export function rememberExampleStart(slug: string, owner: string | null) {
  clearExampleStart();
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return;
  const choice = { slug, owner, at: Date.now() };
  try {
    sessionStorage.setItem(key, JSON.stringify(choice));
  } catch {
    // Still support client-side navigation in the current document.
    fallback = choice;
  }
}

export function matchesExampleStart(slug: string, owner: string) {
  try {
    const choice: Choice | null = fallback ?? JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!choice || !owner || choice.slug !== slug || (choice.owner !== null && choice.owner !== owner))
      return false;
    const age = Date.now() - choice.at;
    return Number.isFinite(choice.at) && age >= 0 && age < lifetime;
  } catch {
    return false;
  }
}
