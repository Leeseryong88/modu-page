import "server-only";
import { access, FREE_PERIOD, inPeriod, POLICY, PREVIOUS_PRICE, PRICE, type Subscription } from "@/lib/subscription";
import { koreaDate, visitParts, type VisitDay } from "@/lib/visit-stats";
import { DAY, emptyDay, shiftDay, type ReportDay } from "@/lib/operations-report";

type SiteActivity = {
  status: string; accessUntil?: number; firstPublishedAt?: string; savedAt?: string;
  publishedAt?: string; statsEnabled?: boolean;
};
type Consent = {
  mode: string; policy: string; due?: number; checkAt?: number; monthlyKRW: number;
  revoked?: boolean; pending?: string; error?: string;
};
export type AccountActivity = {
  created?: number; login?: number; disabled?: boolean;
  site?: SiteActivity; sub?: Subscription; consent?: Consent; policy?: string;
};
type History = { at: number; action: string; refund?: { status: string; amount: number } };
const timestamp = (iso?: string) => iso ? Date.parse(iso) || 0 : 0;
const validAmount = (value: number) => Number.isSafeInteger(value) && value > 0;

// Keep only sums and each payer's first timestamp. No identities, customer keys,
// payment identifiers, site contents or operator notes are in the returned report.
export function collectReport(at: number) {
  const today = koreaDate(at);
  const week = shiftDay(today, -6);
  const month = shiftDay(today, -29);
  const series = new Map<string, ReportDay>();
  const first = new Map<string, number>();
  const current = {
    accounts: 0, paid: 0, trial: 0, support: 0, live: 0, drafts: 0, disabled: 0,
    paidActive: 0, freeActive: 0, weekly: 0, inactive: 0, inactivePaid: 0, expiring: 0,
    renewing: 0, upcomingTrials: 0, upcomingPaid: 0, forecast: 0, mrr: 0,
    pending: 0, overdue: 0, endingPaid: 0,
  };
  const activity = { weekdays: Array<number>(7).fill(0), hours: Array<number>(6).fill(0) };
  const traffic = { sites: 0, views: 0, calls: 0, parts: Object.fromEntries(visitParts.map(p => [p, 0])) };
  const charges = new Map<string, { day: string; trial: number; paid: number }>();
  function day(ms: number) {
    const key = koreaDate(ms);
    if (!series.has(key)) series.set(key, emptyDay(key));
    return series.get(key)!;
  }
  const validTime = (value: number | undefined): value is number =>
    typeof value === "number" && Number.isFinite(value) && value > 0 && value <= at;
  function order(uid: string, time: number, amount: number) {
    if (!uid || !validTime(time) || !validAmount(amount)) return;
    const row = day(time);
    row.gross += amount;
    row.net += amount;
    row.orders++;
    first.set(uid, Math.min(first.get(uid) ?? time, time));
  }
  function event(e: History) {
    if (!validTime(e.at)) return;
    // refundRequests/{uid} is overwritten on a later request. Only a settlement
    // event records the actual payout date; approval alone isn't a cash movement.
    if (e.action === "환불 지급 확인" && e.refund?.status === "settled" && validAmount(e.refund.amount)) {
      const row = day(e.at);
      row.refunds += e.refund.amount;
      row.net -= e.refund.amount;
      row.refundCount++;
    } else if (e.action === "결제 미승인") day(e.at).failed++;
    else if (e.action === "다음 결제 해지" || e.action === "무료 이용 종료") day(e.at).stopped++;
  }
  function account(uid: string, member: AccountActivity) {
    const { site, created, login, consent: c } = member;
    const s = member.sub ?? { version: 0 };
    const firstPayment = first.get(uid);
    const published = timestamp(site?.firstPublishedAt);
    if (validTime(created)) {
      const cohort = day(created);
      cohort.accounts++;
      if (site) cohort.createdSite++;
      if (validTime(published)) cohort.launched++;
      if (firstPayment && firstPayment >= created) cohort.subscribed++;
    }
    if (validTime(published)) day(published).published++;
    if (validTime(s.trialAt)) {
      day(s.trialAt).trials++;
      // Group by the date a trial reaches 30 days, not the date of signup.
      // Cancellations stay in the denominator. Later restarts count only once.
      const due = s.trialAt + FREE_PERIOD;
      if (due <= at) {
        const row = day(due);
        row.mature++;
        if (firstPayment && firstPayment >= s.trialAt) row.converted++;
      }
    }
    if (!validTime(created)) return;
    if (member.disabled || s.suspended) { current.disabled++; return; }
    current.accounts++;
    const state = access(s, site, at);
    const paid = state === "paid" && (s.paidUntil ?? s.end ?? 0) > at;
    if (paid) current.paid++;
    if (state === "trial") current.trial++;
    if (state === "support" || (state === "paid" && !paid)) current.support++;
    if (site?.status === "published" && inPeriod(site, at)) {
      current.live++;
      if (site.statsEnabled) traffic.sites++;
    }
    if (site && !published) current.drafts++;
    const latest = Math.max(...[login, timestamp(site?.savedAt), timestamp(site?.publishedAt)].filter(validTime), 0);
    if (latest && koreaDate(latest) >= month) {
      if (koreaDate(latest) >= week) current.weekly++;
      if (paid) current.paidActive++;
      else current.freeActive++;
      const local = new Date(latest + 9 * 3600000);
      activity.weekdays[local.getUTCDay()]++;
      activity.hours[Math.floor(local.getUTCHours() / 4)]++;
    } else {
      current.inactive++;
      if (paid) current.inactivePaid++;
    }
    if (s.end && s.end > at && s.end <= at + 7 * DAY) current.expiring++;
    if (paid && !s.renew) current.endingPaid++;
    if (!c || c.mode !== "live" || c.revoked) return;
    if (c.pending) { current.pending++; return; }
    if (!s.renew || s.cancelledAt || !c.due) return;
    if (c.due <= at) { current.overdue++; return; }
    if ((!paid && state !== "trial") || !c.checkAt || c.error || c.policy !== POLICY || member.policy !== POLICY ||
      c.due !== s.end || !s.trialAt || (c.monthlyKRW !== PRICE && c.monthlyKRW !== PREVIOUS_PRICE)) return;
    if (paid) { current.renewing++; current.mrr += PRICE; }
    if (c.due > at + 30 * DAY) return;
    const date = koreaDate(c.due);
    const scheduled = charges.get(date) ?? { day: date, trial: 0, paid: 0 };
    if (paid) { scheduled.paid++; current.upcomingPaid++; }
    else { scheduled.trial++; current.upcomingTrials++; }
    current.forecast += PRICE;
    charges.set(date, scheduled);
  }
  function visits(rows: VisitDay[], since?: string) {
    for (const row of rows) {
      if (row.day < week || row.day > today || (since && row.day < koreaDate(timestamp(since)))) continue;
      traffic.views += row.views;
      traffic.calls += row.calls;
      for (const part of visitParts) traffic.parts[part] += row.parts[part] ?? 0;
    }
  }
  function finish() {
    for (const time of first.values()) day(time).firstPaid++;
    const byDay = (a: { day: string }, b: { day: string }) => a.day.localeCompare(b.day);
    return { at, current, activity, traffic, charges: [...charges.values()].sort(byDay),
      series: [...series.values()].sort(byDay) };
  }
  return { order, event, account, visits, finish };
}

export type OperationsReport = ReturnType<ReturnType<typeof collectReport>["finish"]>;
