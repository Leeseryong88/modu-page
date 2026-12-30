import { api } from "./api-client";
import { checkout, checkoutApi } from "./checkout";
import type { EditorCheckout } from "./checkout-review";
import { subscriptionOffer, type LiveView } from "./checkout-state";
import { publicationPlan } from "./publication";
import type { SiteRecord } from "./schema";
import type { Summary } from "./subscription";
import type { Registration, TestView } from "./toss-test";

export type PendingCheckout = EditorCheckout & { owner: string; slug: string; management?: false };
export type ManagementCheckout = Pick<EditorCheckout, "mode" | "result"> & {
  owner: string;
  management: true;
  publish?: string;
};
export type CheckoutRequest = PendingCheckout | ManagementCheckout;
export type CheckoutStatus =
  | { type: "active"; info: Summary }
  | { type: "live"; info: Summary; view: LiveView }
  | { type: "test"; info: Summary; view: TestView };

// Load the provider only on card entry. Drop failed loads so a temporary
// network error can be retried without reloading a draft or a payment callback.
let loadingSdk: Promise<void> | undefined;
export function loadBillingSdk(): Promise<void> {
  if (window.TossPayments) return Promise.resolve();
  if (loadingSdk) return loadingSdk;
  loadingSdk = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(fail, 15000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      loadingSdk = undefined;
      reject(Error("카드 등록창을 불러오지 못했어요. 연결 상태를 확인해 주세요."));
    }
    script.src = "https://js.tosspayments.com/v2/standard";
    script.async = true;
    script.onload = () => {
      if (!window.TossPayments) return fail();
      clearTimeout(timeout);
      resolve();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loadingSdk;
}

async function verifyDraft({ owner, revision, slug }: PendingCheckout) {
  const site = await api<SiteRecord>("/api/site", { signal: AbortSignal.timeout(12000) }, owner);
  if (site.ownerId !== owner || site.revision !== revision || !slug || (site.slug || site.draftSlug) !== slug)
    throw Error("저장한 초안이나 주소가 바뀌었어요. 최신 내용을 확인한 뒤 다시 시도해 주세요.");
  if (!site.slug) {
    const result = await api<{ available: boolean }>(
      "/api/slugs?slug=" + encodeURIComponent(slug),
      { signal: AbortSignal.timeout(12000) },
      owner,
    );
    if (!result.available) throw Error("이미 사용 중인 주소예요. 최종 확인에서 주소를 변경해 주세요.");
  }
}

function summary(owner: string) {
  return api<Summary>("/api/subscription", { signal: AbortSignal.timeout(12000) }, owner);
}

// A provider redirect is never proof of an active plan. Check the same
// signed-in account and only return to publication on server-confirmed access.
export async function readCheckout(request: CheckoutRequest, finish = false): Promise<CheckoutStatus> {
  const { owner, mode } = request;
  const info = await summary(owner);
  const { route } = publicationPlan(info, false);
  if (!request.management && route === "publish") return { type: "active", info };
  if (route === "restricted") throw Error("이 계정은 공개가 제한되어 있어요.");
  const live = mode === "live";
  if (request.management) {
    if (live ? !info.liveBilling : !info.checkout)
      throw Error("지금은 카드를 등록할 수 없어요. 구독 관리에서 다시 확인해 주세요.");
  } else if (live ? !info.liveBilling || route !== "subscribe" : route !== "test") {
    throw Error("지금은 결제를 이용할 수 없어요. 초안은 저장됐어요.");
  }
  const action = finish ? "finish" : "status";
  if (live) {
    const view = await checkout<LiveView>(action, { mode }, owner);
    if (finish) return afterEnrollment(request, view);
    // A non-renewing trial can enroll here even if the site is already public.
    if (request.management && info.renew && view.registered && !view.pending && !view.failed)
      return { type: "active", info };
    return { type: "live", info, view };
  }
  const view = await checkout<TestView>(action, {}, owner);
  if (request.management && view.registered) return { type: "active", info };
  return { type: "test", info, view };
}

async function afterEnrollment(request: CheckoutRequest, view: LiveView): Promise<CheckoutStatus> {
  if (view.pending || view.failed) return readCheckout(request);
  const info = await summary(request.owner);
  if (view.registered && (request.management ? info.renew : publicationPlan(info, false).route === "publish"))
    return { type: "active", info };
  throw Error("구독 승인 결과가 아직 확인되지 않았어요. 다시 결제하지 말고 상태를 확인해 주세요.");
}

export async function confirmSubscription(request: CheckoutRequest, info: Summary, view: LiveView) {
  const { enrollment } = subscriptionOffer(info, view);
  if (!view.registered || request.mode !== "live" || !enrollment)
    throw Error("결제 조건을 다시 확인해 주세요.");
  if (!request.management) await verifyDraft(request);
  const next = await checkout<LiveView>("subscribe", { mode: "live", ...enrollment }, request.owner);
  return afterEnrollment(request, next);
}

export async function prepareCardRegistration(
  request: CheckoutRequest,
  data: Exclude<CheckoutStatus, { type: "active" }>,
) {
  const { mode, owner } = request;
  const live = mode === "live";
  const params =
    data.type === "live"
      ? subscriptionOffer(data.info, data.view).enrollment
      : { version: data.view.version };
  if (!params || data.type !== mode || data.view.registered)
    throw Error("카드 등록 상태를 다시 확인해 주세요.");
  if (!window.TossPayments) throw Error("카드 등록창을 불러오지 못했어요.");
  if (!request.management) await verifyDraft(request);
  const { clientKey, customerKey } = await checkout<Registration>(
    "start",
    live ? { mode, ...params } : params,
    owner,
  );
  if (!clientKey.startsWith(live ? "live_ck_" : "test_ck_")) throw Error("카드 등록 설정을 확인해 주세요.");
  const url = new URL(checkoutApi + "/return", location.origin);
  if (request.management) {
    url.searchParams.set("manage", "1");
    if (live && request.publish) url.searchParams.set("publish", request.publish);
  } else {
    url.searchParams.set("editor", "1");
    url.searchParams.set(live ? "publish" : "revision", String(request.revision));
  }
  const callback = url.href;
  const provider = window.TossPayments(clientKey).payment({ customerKey });
  // Let the official SDK choose its desktop overlay or the required mobile
  // authentication flow. Only the server receives the one-time provider codes.
  return () => provider.requestBillingAuth({ method: "CARD", successUrl: callback, failUrl: callback });
}
