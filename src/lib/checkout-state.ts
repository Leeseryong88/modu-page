import { dateK, firstChargeDay, FREE_PERIOD, monthAfter, POLICY, PRICE, type Summary } from "./subscription";

export type LiveView = {
  registered: boolean;
  version: number;
  now: number;
  pending: boolean;
  failed: boolean;
  orderId: string | null;
};

// Both checkout surfaces quote the same server time, amount and subscription version.
// The server validates the quote again before issuing a card or starting a charge.
export function subscriptionOffer(info: Summary, view?: LiveView) {
  const first = info.canStart;
  const trial = info.state === "trial" && !!info.end;
  const restart = !!info.trialAt && (info.state === "expired" || info.state === "cancelled");
  const startWindow = (info.end ?? 0) - FREE_PERIOD;
  const canSchedule =
    trial &&
    !!view &&
    !!info.trialAt &&
    monthAfter(info.trialAt) === info.end &&
    view.now >= startWindow &&
    view.now < info.end!;
  const eligible =
    (first || canSchedule || restart) &&
    info.state !== "suspended" &&
    !info.renew &&
    !view?.pending &&
    info.refund?.status !== "pending" &&
    info.refund?.status !== "approved";
  const firstDate = view && first ? firstChargeDay(view.now) : undefined;
  const chargeLabel = firstDate
    ? new Date(firstDate + "T00:00:00+09:00").toLocaleDateString("ko-KR", {
        timeZone: "Asia/Seoul",
        dateStyle: "long",
      })
    : restart
      ? "오늘"
      : info.end
        ? dateK(info.end)
        : "";
  const enrollment =
    view && eligible
      ? {
          version: view.version,
          subVersion: info.version,
          firstChargeAt: firstDate ?? (restart ? null : info.end),
          monthlyKRW: PRICE,
          accept: POLICY,
          recurring: true,
        }
      : undefined;
  return { first, trial, restart, startWindow, canSchedule, eligible, chargeLabel, enrollment };
}
