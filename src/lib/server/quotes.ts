import "server-only";
import { FieldPath } from "firebase-admin/firestore";
import { z } from "zod";
import { admin, AppError } from "./firebase";
import { inquiryHash } from "./inquiries";
import { reportTypes, reportConsent } from "@/lib/content-policy";
import { inspectPublication } from "./publication";
import { getForwardedSite, getPublicSite } from "./public-site";
import { slugError, type PublicSite } from "@/lib/schema";
import { inPeriod } from "@/lib/subscription";
import {
  isQuoteContact,
  phoneDigits,
  quoteStages,
  quoteServices,
  quoteConsent,
  quoteDays,
  type Quote,
  type QuotePage,
} from "@/lib/quotes";

const day = 86_400_000;
const id = z.uuidv4();
const time = z.int().positive();
export const quoteInput = z.strictObject({
  requestId: id,
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^\r\n]+$/),
  contact: z.string().trim().max(160).refine(isQuoteContact, "회신받을 전화번호나 이메일을 확인해 주세요."),
  services: z
    .array(z.enum(quoteServices))
    .min(1)
    .max(quoteServices.length)
    .refine((a) => new Set(a).size === a.length),
  message: z.string().trim().min(5, "의뢰 내용을 5자 이상 적어 주세요.").max(2000),
  consent: z.literal(quoteConsent),
  website: z.literal(""),
});
export const reportInput = quoteInput.omit({ name: true, services: true, consent: true }).extend({
  slug: z
    .string()
    .max(30)
    .refine((s) => !slugError(s)),
  reason: z.enum(reportTypes),
  contact: quoteInput.shape.contact.refine((c) => c.includes("@")),
  consent: z.literal(reportConsent),
});
export const quoteList = z.strictObject({
  action: z.literal("quotes"),
  reports: z.boolean().optional(),
  stage: z.union([z.enum(quoteStages), z.literal("priority")]).optional(),
  cursor: z.strictObject({ createdAt: time, id }).optional(),
}).refine((v) => v.stage !== "priority" || v.reports === true);
export const quoteChange = z.strictObject({
  action: z.literal("updateQuote"),
  reports: z.boolean().optional(),
  id,
  revision: z.int().positive(),
  stage: z.enum(quoteStages),
  note: z.string().trim().max(1500),
});
const requests = (reports = false) => admin().db.collection(reports ? "contentReports" : "quoteRequests");
export const freshQuotes = (now: number, reports = false) =>
  requests(reports).where("byStage.new", ">", now - quoteDays * day);
export const urgentReports = (now: number) =>
  requests(true).where("byStage.priority", ">", now - quoteDays * day);
function byStage({ stage, createdAt, report }: Pick<Quote, "stage" | "createdAt" | "report">) {
  const priority = stage === "new" && report && report.priority !== "일반 신고";
  return { [stage]: createdAt, ...(priority ? { priority: createdAt } : {}) };
}

export async function submitQuote(data: z.infer<typeof quoteInput> | z.infer<typeof reportInput>) {
  const { requestId, contact, message, consent } = data;
  const report = "slug" in data ? data : null;
  const name = "name" in data ? data.name : "/" + data.slug;
  const services = "services" in data ? data.services : [data.reason];
  const { db } = admin();
  const normalized = contact.includes("@")
    ? contact.toLowerCase()
    : phoneDigits(contact).replace(/^\+82/, "0");
  const limits = report ? "reportLimits/" : "quoteLimits/";
  const limit = db.doc(limits + inquiryHash(limits + normalized));
  const daily = db.doc(limits + "total");
  const ref = requests(!!report).doc(requestId);
  return db.runTransaction(async (tx) => {
    const [existing, sender, volume] = await tx.getAll(ref, limit, daily);
    if (existing.exists) {
      const record = existing.data() as Quote;
      if (
        record.name !== name ||
        record.contact !== contact ||
        record.message !== message ||
        record.services.join() !== services.join()
      )
        throw new AppError(409, "접수된 내용과 달라요. 새로 문의해 주세요.");
      return { received: true };
    }
    const now = Date.now();
    const recent = sender.data(),
      total = volume.data();
    const today = Math.floor((now + 9 * 3600000) / day);
    const n = recent?.day === today ? recent.count : 0;
    const all = total?.day === today ? total.count : 0;
    if ((recent && now - recent.lastAt < 60_000) || n >= 5)
      throw new AppError(
        429,
        "같은 연락처로 이미 접수하셨어요. 잠시 후 다시 시도하거나 고객센터로 문의해 주세요.",
      );
    if (all >= 300) throw new AppError(429, "오늘 접수가 많아요. 고객센터로 문의해 주세요.");
    let classification: Quote["report"];
    if (report) {
      const site = await getPublicSite(report.slug, tx);
      if (!site)
        throw new AppError(
          404,
          "현재 공개 중인 홈페이지를 찾지 못했어요. 증빙은 고객센터 이메일로 보내 주세요.",
        );
      // The reporter cannot control the scan. No takedown is triggered by the number of reports.
      const signal = inspectPublication(site.content)?.reason;
      const priority =
        signal || report.reason === "불법 촬영물·성착취" || report.reason === "사칭·사기"
          ? "긴급 확인"
          : report.reason.includes("침해")
            ? "권리 확인"
            : "일반 신고";
      classification = {
        slug: site.slug,
        publishedAt: site.publishedAt || "",
        priority,
        ...(signal ? { signal } : {}),
      };
    }
    const item: Quote = {
      id: requestId,
      ...(classification ? { report: classification } : {}),
      name,
      contact,
      services,
      message,
      stage: "new",
      createdAt: now,
      updatedAt: now,
      note: "",
      revision: 1,
    };
    tx.create(ref, { ...item, byStage: byStage(item), consent, consentAt: now });
    tx.set(limit, { day: today, count: n + 1, lastAt: now });
    tx.set(daily, { day: today, count: all + 1, lastAt: now });
    return { received: true };
  });
}

export async function listQuotes({ stage, cursor, reports }: z.infer<typeof quoteList>): Promise<QuotePage> {
  // A single time field per filter also handles priority across all result pages.
  const field = stage ? "byStage." + stage : "createdAt";
  let query = requests(reports)
    .where(field, ">", Date.now() - quoteDays * day)
    .orderBy(field, "desc")
    .orderBy(FieldPath.documentId(), "desc");
  if (cursor) query = query.startAfter(cursor.createdAt, cursor.id);
  const docs = await query.limit(21).get();
  const items = docs.docs.slice(0, 20).map((doc) => {
    const { id, name, contact, services, message, createdAt, updatedAt, stage, note, revision, report } =
      doc.data() as Quote;
    return { id, name, contact, services, message, createdAt, updatedAt, stage, note, revision, report };
  });
  if (reports && items.length) {
    // Compare publication timestamps in one batch without loading private sites or page bodies.
    const slugs = [...new Set(items.flatMap(({ report }) => (report ? [report.slug] : [])))];
    const { db } = admin();
    const sites = slugs.length
      ? await db.getAll(...slugs.map((slug) => db.doc("publicSites/" + slug)), {
          fieldMask: ["publishedAt", "accessUntil"],
        })
      : [];
    const live = new Map(sites.map((s) => [s.id, s.data() as PublicSite | undefined]));
    await Promise.all(sites.filter((s) => !s.exists).map(async ({ id }) => {
      const forwarded = await getForwardedSite(id);
      if (forwarded) live.set(id, forwarded);
    }));
    for (const { report } of items) {
      if (!report) continue;
      const site = live.get(report.slug);
      report.current = !site || !inPeriod(site)
        ? "unavailable"
        : !report.publishedAt || !site.publishedAt
          ? "unknown"
          : site.publishedAt === report.publishedAt ? "same" : "changed";
    }
  }
  const last = items.at(-1);
  return { items, next: docs.size > 20 && last ? { createdAt: last.createdAt, id: last.id } : undefined };
}

export async function updateQuote(
  uid: string,
  { id, stage, note, revision, reports }: z.infer<typeof quoteChange>,
) {
  const ref = requests(reports).doc(id);
  return admin().db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() as Quote | undefined;
    if (!old || old.createdAt <= Date.now() - quoteDays * day)
      throw new AppError(404, "문의가 없거나 보관 기간이 끝났어요.");
    if (old.revision !== revision)
      throw new AppError(409, "다른 관리자가 수정했어요. 작성한 메모를 복사하고 목록을 새로고침해 주세요.");
    tx.update(ref, {
      stage,
      note,
      byStage: byStage({ ...old, stage }),
      revision: revision + 1,
      updatedAt: Date.now(),
      updatedBy: uid,
    });
    return { ok: true };
  });
}

export async function purgeQuotes(now = Date.now()) {
  const { db } = admin();
  const counts = [];
  for (const [name, field, days] of [
    ["quoteRequests", "createdAt", quoteDays],
    ["quoteLimits", "lastAt", 2],
    ["contentReports", "createdAt", quoteDays],
    ["reportLimits", "lastAt", 2],
  ] as const) {
    const old = await db
      .collection(name)
      .where(field, "<=", now - days * day)
      .limit(400)
      .get();
    if (!old.empty) {
      const batch = db.batch();
      for (const doc of old.docs) batch.delete(doc.ref, { lastUpdateTime: doc.updateTime });
      await batch.commit();
    }
    counts.push(old.size);
  }
  return { expired: counts[0] + counts[2], limits: counts[1] + counts[3] };
}
