import { CONTENT_POLICY } from "./content-policy";
import type { SiteRecord } from "./schema";

// Account- and revision-scoped UI continuity for the round trip to billing.
// This never grants access or publishes. The server revalidates the draft.
export const checkoutReviewKey = (owner: string) => "modu:review-before-checkout:" + owner;

export function rememberReview(site: SiteRecord) {
  try {
    sessionStorage.setItem(
      checkoutReviewKey(site.ownerId),
      JSON.stringify({
        owner: site.ownerId,
        revision: site.revision,
        policy: CONTENT_POLICY,
        time: Date.now(),
      }),
    );
  } catch {
    /* Storage is optional. A fresh confirmation is always safe. */
  }
}

export function hasCheckoutReview(site: SiteRecord) {
  try {
    const params = new URLSearchParams(location.search);
    if (params.get("step") !== "5" || params.get("returned") !== String(site.revision)) return false;
    const review = JSON.parse(sessionStorage.getItem(checkoutReviewKey(site.ownerId)) ?? "null");
    return (
      !!review &&
      review.owner === site.ownerId &&
      review.policy === CONTENT_POLICY &&
      review.revision === site.revision &&
      review.time <= Date.now() &&
      Date.now() - review.time < 30 * 60 * 1000
    );
  } catch {
    return false;
  }
}
