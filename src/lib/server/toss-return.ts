import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { checkoutRevision } from "@/lib/publication";
import { SITE_ORIGIN } from "@/lib/brand";
import { dashboardOrigin } from "@/lib/domains";
import { noStore } from "./http";

// Never render a page or run analytics with the provider's one-time code in the URL.
export function tossReturn(req: NextRequest, member: boolean) {
  const query = req.nextUrl.searchParams;
  const live = member && process.env.MODU_TOSS_MODE === "live";
  const origin = dashboardOrigin(SITE_ORIGIN, req.headers.get("host"));
  const url = new URL(live ? "/dashboard/subscription" : member ? "/dashboard/subscription/checkout" : "/dashboard/admin/billing", origin);
  const revision = checkoutRevision(query.get(live ? "publish" : "revision"));
  if (member && revision && query.get("editor") === "1") {
    url.pathname = "/dashboard/editor";
    url.searchParams.set("step", "5");
    url.searchParams.set("returned", revision);
    url.searchParams.set("payment", live ? "live" : "test");
  } else if (member && !live && query.get("manage") === "1") {
    url.pathname = "/dashboard/subscription";
  } else if (member && revision) url.searchParams.set(live ? "publish" : "revision", revision);
  else if (!live && member && query.get("preview") === "1") url.searchParams.set("preview", "1");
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
    const prefix = live ? "mp-live-" : "mp-test-";
    res.cookies.set(prefix + "customer", customer, settings);
    res.cookies.set(prefix + "auth", auth, settings);
  }
  return res;
}
