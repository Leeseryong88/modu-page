import { NextRequest, NextResponse } from "next/server";
import { SITE_ORIGIN } from "@/lib/brand";
import { noStore } from "@/lib/server/http";

// Strip the single-use code before any page, analytics or third-party scripts load.
// Only an authenticated operator's POST can redeem it against their outstanding request.
export async function GET(req: NextRequest) {
  const url = new URL("/dashboard/admin/billing", SITE_ORIGIN);
  const query = req.nextUrl.searchParams;
  const auth = query.get("authKey");
  const customer = query.get("customerKey");
  const ok = !!(auth && auth.length <= 300 && customer && /^[a-f0-9-]{36}$/.test(customer));
  url.searchParams.set("result", ok ? "finish" : "cancel");
  const res = NextResponse.redirect(url, {
    status: 303,
    headers: { ...noStore, "Referrer-Policy": "no-referrer" },
  });
  if (ok && customer && auth) {
    const settings = {
      httpOnly: true,
      secure: url.protocol === "https:",
      sameSite: "lax" as const,
      path: "/api/admin/toss-test",
      maxAge: 180,
    };
    res.cookies.set("mp-test-customer", customer, settings);
    res.cookies.set("mp-test-auth", auth, settings);
  }
  return res;
}
