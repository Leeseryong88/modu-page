import "server-only";
import { CONTENT_POLICY } from "@/lib/content-policy";
import { newSlugError } from "@/lib/domains";
import { inPeriod } from "@/lib/subscription";
import { validateBookingEdits } from "./bookings";
import { publishAccess } from "./subscriptions";
import { finishGuide, finishSections } from "@/lib/section-edit";
import { screenPublication } from "./publication";
import { MAX_EVENTS, onlyVisible, type SiteEvent } from "@/lib/site-structure";
import { hasSchedule, scheduleRestriction, type ScheduleChange } from "@/lib/schedule";
import { FieldPath } from "firebase-admin/firestore";
import { EMPTY_CONTENT, imageIds, publishIssues, slugError, type SiteContent, type SiteRecord, type PublicSite } from "@/lib/schema";
import { guideFor, missingDestinations, newGuide, type GuideState } from "@/lib/editor-guide";
import { pendingExamples, remainingExamples, sampleNotices, usesGuideReview } from "@/lib/sample-review";
import { admin, AppError } from "./firebase";
import { archive, type SavedVersion } from "./versions";
function effective(site: SiteRecord): SiteRecord {
  return site.status === "published" && !inPeriod(site) ? {...site, status:"private"} : site;
}
export function freshSite(ownerId: string): SiteRecord { return { ownerId, draft: { ...EMPTY_CONTENT }, draftSlug: "", published: null, slug: null, status: "draft", revision: 0, savedAt: null, firstPublishedAt: null, publishedAt: null }; }
export async function getSite(uid: string): Promise<SiteRecord> {
  const snapshot = await admin().db.doc(`sites/${uid}`).get();
  return snapshot.exists ? effective(snapshot.data() as SiteRecord) : freshSite(uid);
}
export async function saveSite(uid: string, content: SiteContent, revision: number, publishSlug?: string, draftSlug?: string, sample?:string | null, personalized=false, restore?: SavedVersion, trial?:string,checkoutVersion?:number,rights?:string): Promise<SiteRecord> {
  // Keep the existing server callers compatible, including checkout and
  // version restore. New callers pass named options to the same transaction.
  return commitSite(uid, content, revision, {
    publishSlug, draftSlug, sample, personalized, restore, trial, checkoutVersion, rights,
  });
}

type CommitOptions = {
  publishSlug?: string;
  draftSlug?: string;
  sample?: string | null;
  personalized?: boolean;
  restore?: SavedVersion;
  trial?: string;
  checkoutVersion?: number;
  rights?: string;
  // Explicit approval of this submitted revision. Never inherited from an earlier draft.
  publishAsIs?: true;
  guide?: GuideState;
  writeId?: string;
  // Internal to start-site. Never accept an origin or baseline in a client PUT.
  template?: { slug: string; industry?: string };
};

export async function commitSite(uid: string, content: SiteContent, revision: number, options: CommitOptions) {
  const { publishSlug, draftSlug, personalized = false, restore, trial, checkoutVersion, rights, template, guide } = options;
  const sample = template?.slug ?? options.sample;
  const asIs = options.publishAsIs === true && rights === CONTENT_POLICY && publishSlug !== undefined;
  // A payment handoff saves the recoverable draft first. Only publication
  // commits staged removals, including a publish from the checkout route.
  const staged = publishSlug !== undefined && content.navigation?.pendingRemoval ? content : undefined;
  if (staged) content = finishSections(staged);
  const { db } = admin();
  if(restore && publishSlug!==undefined) throw new AppError(400,"이전 버전은 초안으로만 복원할 수 있어요.");
  if (publishSlug !== undefined) {
    const error = slugError(publishSlug);
    if (error) throw new AppError(400, error, [{ path: "slug", message: error, step: 4 }]);
    const issues = asIs ? [] : publishIssues(content);
    if (issues.length) throw new AppError(400, "공개 전에 아래 항목을 확인해주세요.", issues);
    screenPublication(onlyVisible(content));
  }
  return db.runTransaction(async tx => {
    const siteRef = db.doc(`sites/${uid}`);
    // A new draft needs both documents. Read them in one round trip, while
    // keeping the existing single read for subsequent autosaves.
    const [snapshot, history] = revision === 0
      ? await tx.getAll(siteRef, db.doc(`siteRevisions/${uid}`))
      : [await tx.get(siteRef)];
    const site = snapshot.exists ? effective(snapshot.data() as SiteRecord) : freshSite(uid);
    if (revision !== site.revision) throw new AppError(409, "다른 창에서 내용이 변경됐어요. 현재 내용을 복사해 보관한 뒤 새로고침해주세요.");
    // Zero still means “no site” to old clients. A new site's first saved
    // revision must exceed every revision acknowledged by a deleted site, or
    // an old tab can overwrite (or delete) its replacement with the same UID.
    const lastRevision = snapshot.exists ? site.revision : (history?.get("lastRevision") ?? 0);
    if (restore && (restore.ownerId!==uid || !site.versions?.some(v=>v.id===restore.id)))
      throw new AppError(409,"저장 목록이 변경됐어요. 최신 목록을 다시 확인해 주세요.");
    if (publishSlug !== undefined && site.slug && site.slug !== publishSlug)
      throw new AppError(409, "홈페이지 주소가 달라졌어요. 새로고침 후 다시 확인해 주세요.");
    if (publishSlug !== undefined) {
      const error = !site.slug && newSlugError(publishSlug);
      if (error) throw new AppError(400, error, [{ path: "slug", message: error, step: 4 }]);
      const slugDoc = await tx.get(db.doc(`slugs/${publishSlug}`));
      if (slugDoc.exists && slugDoc.data()?.ownerId !== uid) throw new AppError(409, "이미 사용 중인 주소예요. 다른 주소를 입력해주세요.", [{ path: "slug", message: "이미 사용 중인 주소예요.", step: 4 }]);
    }
    const required = new Set(imageIds(content));
    // Keep previously used photos in the owner's library when a placement is
    // removed. Read before writing so cleanup and save serialize safely.
    const previous = new Set(imageIds(site.draft));
    // Previously saved library images are already protected from cleanup.
    // Validate all on publish. During autosave read only additions and removals.
    const retainedIds = [...new Set([...previous, ...required])].filter(id =>
      publishSlug !== undefined || !!restore || !previous.has(id) || !required.has(id));
    const retainedDocs = retainedIds.length ? await tx.getAll(...retainedIds.map(id => db.doc(`sites/${uid}/media/${id}`))) : [];
    for (const doc of retainedDocs) {
      if (required.has(doc.id) && doc.data()?.state !== "ready") throw new AppError(400, "사진 등록이 완료되지 않았어요. 사진을 다시 등록해주세요.");
    }

    const now = new Date().toISOString();
    const updated: SiteRecord = { ...site, ownerId: uid, draft: content, draftSlug: publishSlug ?? site.slug ?? draftSlug ?? site.draftSlug ?? "", revision: lastRevision + 1, savedAt: now };
    // Private receipt for this revision only. Never skip the transaction's
    // revision check, even on a retry bearing the same identifier.
    if (options.writeId && publishSlug === undefined) updated.lastDraftWrite = options.writeId;
    else delete updated.lastDraftWrite;
    if (sample !== undefined || restore) delete updated.guide;
    const progress = guide ?? (staged && site.guide);
    if (progress) updated.guide = guideFor(content, staged ? finishGuide(staged, progress) : progress);
    if (sample) {
      updated.sample = sample;
      updated.exampleOrigin = { slug:sample, images:imageIds(content), personalized };
    }
    if (template && updated.exampleOrigin) {
      updated.exampleOrigin.baseline = content;
      if (template.industry) updated.exampleOrigin.industry = template.industry;
      updated.guide = newGuide();
    }
    if (sample===null) delete updated.exampleOrigin;
    if (restore) {
      delete updated.sample;
      delete updated.exampleOrigin;
      if (restore.guide) updated.guide = restore.guide;
      if (restore.sample) updated.sample=restore.sample;
      if (restore.exampleOrigin) updated.exampleOrigin=restore.exampleOrigin;
    }
    // Reused example photos stay labelled after reload, even in a blank
    // draft. Use media records already read in this transaction.
    if (!sample) {
      const marked = new Set(updated.exampleOrigin?.images.filter(id => required.has(id)));
      for (const doc of retainedDocs)
        if (required.has(doc.id) && doc.data()?.example === true) marked.add(doc.id);
      if (marked.size || updated.exampleOrigin?.slug)
        updated.exampleOrigin = { ...(updated.exampleOrigin ?? { personalized: true }), images: [...marked] };
      else delete updated.exampleOrigin;
    }
    if (sample===null || publishSlug!==undefined) delete updated.sample;
    // Both the editor and checkout require explicit consent for as-is publication.
    // Keep checking the address, policy, ownership, revision, media and subscription.
    let exampleFields: string[] = [];
    if (publishSlug !== undefined) {
      const samples = remainingExamples(asIs ? onlyVisible(content) : content, updated);
      if (asIs) {
        exampleFields = sampleNotices(samples);
      } else if (usesGuideReview(updated)) {
        const missing = missingDestinations(content);
        if (missing.length) throw new AppError(400, "대표 버튼이 연결될 곳을 확인해 주세요.", missing);
        if (pendingExamples(samples, updated.guide?.kept).length)
          throw new AppError(400, "최종 확인에서 예시 정보와 사진 사용 권한을 확인해 주세요.");
      }
    }
    if (publishSlug !== undefined) await validateBookingEdits(tx, uid, onlyVisible(content).schedule ?? [], site.published);
    const until = publishSlug!==undefined ? await publishAccess(tx,uid,site,trial,checkoutVersion) : undefined;
    // The public document is deliberately built field by field below.
    // Archive the old live content once when upgrading a pre-history record.
    if (publishSlug!==undefined && site.published && !site.versions?.some(v=>v.reason==="published")) {
      updated.versions=archive(tx,uid,updated.versions,{...site,draft:site.published},"published",site.publishedAt ?? now);
    }
    if (site.revision>0 && (restore || sample!==undefined)) {
      updated.versions=archive(tx,uid,updated.versions,site,restore?"restored":"replaced",now);
    }
    if (publishSlug !== undefined) {
      updated.versions=archive(tx,uid,updated.versions,updated,"published",now);
      updated.slug = publishSlug; updated.status = "published"; updated.published = onlyVisible(content);
      updated.firstPublishedAt ||= now; updated.publishedAt = now;
      if(rights) updated.publicationCheck = { policy:rights, at:now, revision:updated.revision };
      if(until)updated.accessUntil=until;
      const publicSite: PublicSite = { ...(until && {accessUntil:until}), ...(site.statsEnabled && { statsEnabled:true }), ownerId: uid, slug: publishSlug, content: updated.published, firstPublishedAt: updated.firstPublishedAt, publishedAt: now };
      if (asIs && (exampleFields.length || publishIssues(content).length)) publicSite.exampleFields = exampleFields;
      tx.set(db.doc(`slugs/${publishSlug}`), { ownerId: uid });
      tx.set(db.doc(`publicSites/${publishSlug}`), publicSite);
    }
    for (const doc of retainedDocs) if (doc.data()?.state === "ready" && doc.data()?.library !== true) tx.update(doc.ref, { library: true });
    tx.set(siteRef, updated);
    return updated;
  });
}
// Only the selected event may cross from a private draft to the live document.
export async function changeSchedule(uid:string, change:ScheduleChange):Promise<SiteRecord> {
  if(change.action==="save" && change.publish) screenPublication(change.entry);
  const {db}=admin();
  const id=change.action==="delete" ? change.id : change.entry.id;
  function update(entries:SiteEvent[] = []) {
    if (change.action==="delete") return entries.filter(e=>e.id!==id);
    if (entries.some(e=>e.id===id)) return entries.map(e=>e.id===id ? change.entry : e);
    if (entries.length>=MAX_EVENTS) throw new AppError(400,"일정은 최대 50개까지 등록할 수 있어요. 지난 일정을 삭제한 뒤 다시 시도해 주세요.");
    return [...entries,change.entry];
  }
  return db.runTransaction(async tx=>{
    const ref=db.doc(`sites/${uid}`);
    const snap=await tx.get(ref);
    if (!snap.exists) throw new AppError(404,"홈페이지를 먼저 만들어 주세요.");
    const site=effective(snap.data() as SiteRecord);
    if (site.revision!==change.revision) throw new AppError(409,"다른 창에서 변경했어요. 최신 일정을 불러온 후 다시 시도해 주세요.");
    const live=site.status==="published" && site.published && site.slug;
    const onSite=!!live && site.published?.schedule?.some(e=>e.id===id);
    const inDraft = site.draft.schedule?.some(e => e.id === id);
    if (change.action==="delete" && !onSite && !inDraft)
      throw new AppError(404,"이미 삭제된 일정이에요.");
    const applyLive=change.action==="delete" ? onSite : change.publish;
    // Saving a new draft or duplicating a row is also an addition. Existing
    // private entries may still be corrected or removed without publishing.
    const needsCalendar = change.action === "save" && (!inDraft || change.publish);
    if (needsCalendar) {
      const restriction = scheduleRestriction(site);
      if (restriction) throw new AppError(400, restriction);
    }
    const publicRef = live ? db.doc("publicSites/" + site.slug) : null;
    const current = (needsCalendar || applyLive) && publicRef
      ? (await tx.get(publicRef)).data() as PublicSite | undefined : undefined;
    if ((needsCalendar || applyLive) &&
        (!current || current.ownerId !== uid || current.slug !== site.slug || !inPeriod(current) ||
         (needsCalendar && !hasSchedule(current.content))))
      throw new AppError(409,"공개 상태가 바뀌었어요. 최신 일정을 불러와 주세요.");
    const now=new Date().toISOString();
    const next:SiteRecord={...site,draft:{...site.draft,schedule:update(site.draft.schedule)},revision:site.revision+1,savedAt:now};
    if (applyLive) {
      if (!publicRef || !current || !site.published) throw new AppError(400,"홈페이지를 먼저 공개해 주세요.");
      if (change.action === "save" && usesGuideReview(site)) {
        const entries = pendingExamples(remainingExamples(next.draft, site), site.guide?.kept);
        if (entries.some(item => item.path === "schedule." + id || item.path === "schedule." + id + ".url"))
          throw new AppError(400, "편집기에서 예시 일정을 수정하거나 확인한 뒤 공개해 주세요.");
      }
      const schedule=update(site.published.schedule);
      await validateBookingEdits(tx, uid, schedule, site.published);
      next.published={...site.published,schedule};
      next.publishedAt=now;
      if(change.action==="save"&&change.rights)next.publicationCheck={policy:change.rights,at:now,revision:next.revision};
      // Editing the time or title alone must not activate a sample link.
      const fields = current.exampleFields;
      const changedLink = change.action === "delete" ||
        change.entry.url !== site.published.schedule?.find((entry) => entry.id === id)?.url;
      tx.update(publicRef, {
        "content.schedule": schedule,
        publishedAt: now,
        ...(fields && changedLink && { exampleFields: fields.filter((key) => key !== "schedule.schedule." + id + ".url") }),
      });
    }
    tx.update(ref,{draft:next.draft,revision:next.revision,savedAt:now,
      ...(applyLive ? {published:next.published,publishedAt:now} : {}),
      ...(applyLive&&next.publicationCheck?{publicationCheck:next.publicationCheck}:{})});
    return next;
  });
}

export async function unpublishSite(uid: string, revision: number) {
  const { db } = admin();
  return db.runTransaction(async tx => {
    const ref = db.doc(`sites/${uid}`);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError(404, "홈페이지가 없어요.");
    const site = snap.data() as SiteRecord;
    if (site.revision !== revision) throw new AppError(409, "다른 창에서 변경됐어요. 새로고침 후 다시 시도해주세요.");
    if (!site.slug) throw new AppError(400, "아직 공개하지 않은 홈페이지예요.");
    const next: SiteRecord = { ...site, status: "private", revision: revision + 1 };
    tx.delete(db.doc(`publicSites/${site.slug}`)); tx.set(ref, next);
    return next;
  });
}
export async function deleteSite(uid: string, revision: number) {
  const { db, bucket } = admin();
  const ref = db.doc(`sites/${uid}`);
  const retired = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError(404, "홈페이지가 없어요.");
    const site = snap.data() as SiteRecord;
    if (site.revision !== revision) throw new AppError(409, "다른 창에서 변경됐어요. 새로고침 후 다시 시도해주세요.");
    // Freeze the exact set before the owner can start again. A folder-wide
    // delete after commit also destroys photos uploaded by the replacement.
    const media = await tx.get(ref.collection("media").select("state"));
    const photos = media.docs.filter(doc => doc.get("state") === "ready");
    for (const doc of photos) tx.update(doc.ref, { state: "deleting", library: false });
    // The slug reservation stays so old links and QR codes never lead to another owner's site.
    if (site.addressId) tx.delete(db.doc("addressTargets/" + site.addressId));
    if (site.slug) tx.delete(db.doc(`publicSites/${site.slug}`));
    tx.delete(db.doc(`siteStats/${uid}`));
    tx.set(db.doc(`siteRevisions/${uid}`), { lastRevision: site.revision });
    for(const version of site.versions ?? []) tx.delete(ref.collection("versions").doc(version.id));
    tx.delete(ref);
    return photos.map(doc => doc.id);
  });
  if (!retired.length) return freshSite(uid);
  try {
    const prefix = `users/${uid}/media/`;
    const ids = new Set(retired);
    const [files] = await bucket.getFiles({ prefix });
    const targets = files.filter(file => {
      const id = file.name.slice(prefix.length).replace(/-(?:thumb|display|compact(?:-avif)?)$/, "");
      return ids.has(id);
    });
    for (let i = 0; i < targets.length; i += 12) {
      await Promise.all(targets.slice(i, i + 12).map(file => file.delete({ ignoreNotFound: true })));
    }
    for (let i = 0; i < retired.length; i += 200) {
      const batch = db.batch();
      for (const id of retired.slice(i, i + 200)) batch.delete(ref.collection("media").doc(id));
      await batch.commit();
    }
  } catch {
    // The site deletion already committed. Preserve unreferenced, non-library
    // records for cleanup-media, which rechecks all current references.
    console.warn("Site removed. Media cleanup incomplete.");
    return { ...freshSite(uid), mediaCleanupPending: true };
  }
  return freshSite(uid);
}
export { getPublicSite } from "./public-site";
export async function listPublicSites(cursor?: string | null) {
  let query = admin().db.collection("publicSites").orderBy("firstPublishedAt", "desc").orderBy(FieldPath.documentId(), "desc").limit(13);
  if (cursor) {
    try {
      const [date, slug] = JSON.parse(Buffer.from(cursor, "base64url").toString());
      if (typeof date !== "string" || typeof slug !== "string" || slugError(slug) || !/^\d{4}-\d{2}-\d{2}T/.test(date)) throw new Error();
      query = query.startAfter(date, slug);
    } catch { throw new AppError(400, "목록을 다시 불러와주세요."); }
  }
  const docs = (await query.get()).docs;
  const page = docs.slice(0, 12).map(doc => doc.data() as PublicSite);
  const items=page.filter(site=>inPeriod(site));
  const last = page.at(-1);
  return { items, cursor: docs.length > 12 && last ? Buffer.from(JSON.stringify([last.firstPublishedAt, last.slug])).toString("base64url") : null };
}
