export const RESERVED_SLUGS = new Set([
  "api",
  "dashboard",
  "login",
  "signup",
  "logout",
  "reset-password",
  "admin",
  "www",
  "mail",
  "support",
  "help",
  "about",
  "contact",
  "terms",
  "privacy",
  "robots",
  "sitemap",
  "favicon",
  "assets",
  "images",
  "static",
  "auth",
  "account",
  "settings",
  "preview",
  "examples",
  "use-cases",
  "null",
  "undefined",
]);
export function slugError(value: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/.test(value))
    return "영문 소문자·숫자·하이픈으로 3~30자, 처음과 끝은 영문 또는 숫자로 입력해주세요.";
  if (RESERVED_SLUGS.has(value)) return "서비스에서 사용 중인 주소예요. 다른 주소를 입력해주세요.";
  return null;
}

export const rootDomain = "ismypage.com";
export const addressChangeInterval = 30 * 24 * 60 * 60 * 1000;
export type AddressUpdate = {
  slug: string;
  draftSlug: string;
  revision: number;
  addressChangedAt: number;
};
export const serviceOrigin = "https://www." + rootDomain;
export const legacyOrigin = "https://modu-page.vercel.app";
export const isServiceOrigin = (origin: string) =>
  origin === serviceOrigin || origin === "https://" + rootDomain || origin === legacyOrigin;

// Keep cookie-bound callbacks on the original, trusted dashboard host.
export function dashboardOrigin(configured: string, host: string | null) {
  const requested = "https://" + host;
  return isServiceOrigin(configured) && isServiceOrigin(requested) ? requested : configured;
}

export function canUseSubdomain(slug: string) {
  return newSlugError(slug) === null;
}

// Browsers interpret xn-- labels as IDNs. Keep legacy links for those names
// and Next's status pages instead of generating ambiguous new addresses.
export function newSlugError(slug: string): string | null {
  return slugError(slug) || (slug.startsWith("xn--") || slug === "404" || slug === "500"
    ? "홈페이지 주소로 쓸 수 없는 이름이에요. 다른 이름을 입력해 주세요."
    : null);
}

export function tenantSlug(host: string | null): string | null {
  const name = host?.toLowerCase().replace(/:\d+$/, "");
  const suffix = "." + rootDomain;
  if (!name?.endsWith(suffix)) return null;
  const slug = name.slice(0, -suffix.length);
  return canUseSubdomain(slug) ? slug : null;
}

export function publishedUrl(origin: string, slug: string) {
  if (isServiceOrigin(origin) && canUseSubdomain(slug)) return "https://" + slug + "." + rootDomain;
  return origin + "/" + encodeURIComponent(slug);
}

export function visitorOriginMatches(origin: string | null, host: string | null, slug: string) {
  return tenantSlug(host) === slug && origin === "https://" + slug + "." + rootDomain;
}
