import "server-only";
import { inPeriod } from "@/lib/subscription";
import { admin, AppError } from "./firebase";
import { viewPermit } from "./view-permit";
import {
  addVisit,
  koreaDayStart,
  lastWeek,
  type VisitEvent,
  type VisitSummary,
  type VisitDay,
} from "@/lib/visit-stats";
import { kindFor, sectionsFor } from "@/lib/page-model";
import type { PublicSite, SiteRecord } from "@/lib/schema";

export async function setVisitStats(uid: string, slug: string, enabled: boolean) {
  const { db } = admin();
  if (enabled && !viewPermit(slug))
    throw new AppError(503, "방문 통계 연결을 준비하고 있어요. 잠시 후 다시 시도해 주세요.");
  await db.runTransaction(async (tx) => {
    const owner = db.doc("sites/" + uid);
    const site = (await tx.get(owner)).data() as SiteRecord | undefined;
    if (!site || !inPeriod(site) || site.slug !== slug || site.ownerId !== uid || site.status !== "published")
      throw new AppError(409, "공개 중인 홈페이지에서만 설정할 수 있어요. 새로고침해 주세요.");
    const live = db.doc("publicSites/" + slug);
    const snapshot = await tx.get(live);
    if (snapshot.data()?.ownerId !== uid)
      throw new AppError(409, "공개 상태가 바뀌었어요. 새로고침해 주세요.");
    // Independent of draft revision. Normal saves also read the owner record
    // in their transaction, so neither setting nor content can be lost.
    tx.update(owner, { statsEnabled: enabled });
    tx.update(live, { statsEnabled: enabled });
  });
}

export async function visitSummary(uid: string): Promise<VisitSummary> {
  const { db } = admin();
  const site = (await db.doc("sites/" + uid).get()).data() as SiteRecord | undefined;
  const now = Date.now();
  if (!site?.statsEnabled || !inPeriod(site) || site.status !== "published" || !site.slug)
    return { enabled: false, days: lastWeek([], now), inquiries: 0 };
  // Each owner has one live address. Start after the first publication of
  // this site, even if a previous one was retired earlier the same day.
  const start = [koreaDayStart(now), site.firstPublishedAt ?? ""].sort().at(-1)!;
  const [aggregate, count] = await Promise.all([
    db.doc("siteStats/" + uid).get(),
    db
      .collection("inboxes/" + uid + "/messages")
      .where("createdAt", ">=", start)
      .count()
      .get(),
  ]);
  return {
    enabled: true,
    days: lastWeek(aggregate.data()?.days as VisitDay[] | undefined, now),
    inquiries: count.data().count,
  };
}

// One bounded rolling aggregate per owner, no raw events, IP addresses, user
// agents, page titles, phone numbers, or private draft records.
export async function recordVisit(slug: string, event: VisitEvent) {
  const { db } = admin();
  return db.runTransaction(async (tx) => {
    const live = (await tx.get(db.doc("publicSites/" + slug))).data() as PublicSite | undefined;
    if (!live?.statsEnabled || !inPeriod(live) || live.slug !== slug) return false;
    const allowed = new Set([
      "hero",
      ...sectionsFor(live.content, false).map((id) => kindFor(live.content, id)),
    ]);
    const parts = event.parts.filter((p) => allowed.has(p));
    const phone = event.phone && !!live.content.phone;
    if (!parts.length && !event.view && !phone) return false;
    const ref = db.doc("siteStats/" + live.ownerId);
    const days = (await tx.get(ref)).data()?.days as VisitDay[] | undefined;
    const next = addVisit(days ?? [], { ...event, parts, phone });
    tx.set(ref, { days: next });
    return true;
  });
}
