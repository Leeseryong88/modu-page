import type { Summary } from "./subscription";

// Only the server can grant access. This decides which step to show.
export type PublicationRoute = "publish" | "subscribe" | "sandbox" | "test" | "restricted" | "checking";

export function publicationPlan(info: Summary | undefined, update: boolean) {
  let route: PublicationRoute;
  if (!info) route = "checking";
  else if (info.state === "suspended") route = "restricted";
  else if (["paid", "trial", "support", "legacy"].includes(info.state)) route = "publish";
  else if (info.canStart && !info.liveBilling && info.sandboxTrial)
    route = info.checkout ? "test" : "sandbox";
  else route = "subscribe";

  const label =
    route === "checking"
      ? "구독 확인 중…"
      : route === "restricted"
        ? "공개 제한"
        : route === "publish"
          ? update
            ? "공개 내용 업데이트"
            : "공개하기"
          : info?.canStart
            ? "1개월 무료로 공개하기"
            : "구독하고 공개하기";
  return { route, label, blocked: route === "checking" || route === "restricted" };
}

export function checkoutRevision(value: string | null) {
  return value && /^[1-9]\d{0,10}$/.test(value) ? value : undefined;
}
