import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/brand";
import { EXAMPLES } from "@/lib/examples";

// Only the service's public pages belong here. Customer sites use separate hosts.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "/",
    "/examples",
    "/service/pricing",
    "/service/quote",
    ...EXAMPLES.map(({ slug }) => "/examples/" + slug),
  ].map((path) => ({ url: SITE_ORIGIN + path }));
}
