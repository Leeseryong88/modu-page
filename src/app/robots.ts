import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/brand";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/api", "/login", "/signup", "/reset-password"],
    },
    sitemap: SITE_ORIGIN + "/sitemap.xml",
  };
}
