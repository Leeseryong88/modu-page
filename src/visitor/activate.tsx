import { hydrateRoot } from "react-dom/client";
import { BusinessTemplate } from "@/components/business-template";
import type { PublicSite } from "@/lib/schema";

// Hydrate the published content only. Next handles development and remains the
// fallback if it ever supplies its own runtime for this page again.
const entry = document.getElementById("modu-visitor");
const root = document.getElementById("main");
if (root && entry?.dataset.site && !document.getElementById("__NEXT_DATA__")) {
  const { slug, content, ownerId } = JSON.parse(entry.dataset.site) as PublicSite;
  hydrateRoot(root, <BusinessTemplate content={content} ownerId={ownerId} slug={slug} />);
  if (entry.dataset.font) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = entry.dataset.font;
    document.head.append(link);
  }
  const proof = entry.dataset.visits;
  if (proof) void import("./stats").then(({ trackViews }) => trackViews(root, slug, proof)).catch(() => {});
  if (entry.dataset.analytics) {
    void import("@vercel/analytics").then(({ inject }) => inject());
  }
}
