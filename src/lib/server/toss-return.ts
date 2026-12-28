import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { SITE_ORIGIN } from "@/lib/brand";
import { dashboardOrigin } from "@/lib/domains";
import { noStore } from "./http";

// Never render a page or run analytics with the provider's one-time code in the URL.
export function tossReturn(req: NextRequest, member: boolean) {
  const query = req.nextUrl.searchParams;
  const origin = dashboardOrigin(SITE_ORIGIN, req.headers.get("host"));
  const url = new URL(member ? "/dashboard/subscription/checkout" : "/dashboard/admin/billing", origin);
  const revision = query.get("revision");
  if (member && revision && /^[1-9]\d{0,10}$/.test(revision)) url.searchParams.set("revision", revision);
  else if (member && query.get("preview") === "1") url.searchParams.set("preview", "1");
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
      path: member ? "/api/subscription/checkout" : "/api/admin/toss-test",
      maxAge: 180,
    };
    res.cookies.set("mp-test-customer", customer, settings);
    res.cookies.set("mp-test-auth", auth, settings);
  }
  return res;
}
