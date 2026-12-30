import { CONTENT_POLICY } from "./content-policy";
import type { SiteRecord } from "./schema";

// Account- and revision-scoped UI continuity for the round trip to billing.
// This never grants access or publishes. The server revalidates the draft.
export const checkoutReviewKey = (owner: string) => "modu:review-before-checkout:" + owner;

export type EditorCheckout = {
  mode: "live" | "test";
  revision: number;
  result?: "finish" | "cancel";
};

export function rememberReview(site: SiteRecord, mode?: EditorCheckout["mode"]) {
  try {
    sessionStorage.setItem(
      checkoutReviewKey(site.ownerId),
      JSON.stringify({
        owner: site.ownerId,
        revision: site.revision,
        mode,
        policy: CONTENT_POLICY,
        time: Date.now(),
      }),
    );
  } catch {
    /* Storage is optional. A fresh confirmation is always safe. */
  }
}

export function hasCheckoutReview(site: SiteRecord, mode?: EditorCheckout["mode"]) {
  try {
    const params = new URLSearchParams(location.search);
    if (params.get("step") !== "5" || params.get("returned") !== String(site.revision)) return false;
    const review = JSON.parse(sessionStorage.getItem(checkoutReviewKey(site.ownerId)) ?? "null");
    return (
      !!review &&
      review.owner === site.ownerId &&
      review.policy === CONTENT_POLICY &&
      review.revision === site.revision &&
      (!mode || review.mode === mode) &&
      review.time <= Date.now() &&
      Date.now() - review.time < 30 * 60 * 1000
    );
  } catch {
    return false;
  }
}

export function editorCheckoutReturn(site: SiteRecord): EditorCheckout | undefined {
  const params = new URLSearchParams(location.search);
  const mode = params.get("payment");
  const result = params.get("result");
  if ((mode !== "live" && mode !== "test") || (result !== "finish" && result !== "cancel")) return;
  if (!hasCheckoutReview(site, mode)) return;
  return { mode, result, revision: site.revision };
}
