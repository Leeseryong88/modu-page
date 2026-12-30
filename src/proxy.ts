import { NextRequest, NextResponse } from "next/server";
import { rootDomain, tenantSlug } from "@/lib/domains";

// Only the visitor document, its static files and its own public endpoints
// belong on a tenant host. Never serve the editor or admin routes there.
export function proxy(req: NextRequest) {
  const host = req.headers.get("host")?.toLowerCase().replace(/:\d+$/, "");
  if (!host?.endsWith("." + rootDomain) || host === "www." + rootDomain) return NextResponse.next();
  const slug = tenantSlug(host);
  const missing = () => new NextResponse(null, {
    status: 404,
    headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
  if (!slug) return missing();
  const { pathname, searchParams } = req.nextUrl;
  if (pathname === "/" || /^\/share\/\d+\.jpg$/.test(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/" + slug + (pathname === "/" ? "" : pathname);
    url.searchParams.delete("slug");
    url.searchParams.delete("file");
    return NextResponse.rewrite(url);
  }
  if (pathname === "/api/public/inquiries/" + slug || pathname === "/api/public/views/" + slug ||
    pathname === "/api/public/bookings/" + slug)
    return NextResponse.next();
  if (pathname.startsWith("/api/media/") && searchParams.get("site") === slug) return NextResponse.next();
  if (/^\/(?:_next\/static\/|_vercel\/insights\/|modu-visitor\/|brand\/|images\/|fonts\/|favicon\.ico$)/.test(pathname))
    return NextResponse.next();
  return missing();
}

export const config = {
  matcher: [{ source: "/:path*", has: [{ type: "host", value: "(?!www\\.).+\\.ismypage\\.com" }] }],
};
