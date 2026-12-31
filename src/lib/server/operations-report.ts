import "server-only";
import type { Query, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { inPeriod } from "@/lib/subscription";
import { admin } from "./firebase";
import { collectReport, type AccountActivity, type OperationsReport } from "./operations-metrics";

// The member directory is paged for display. This report must cover the whole
// service, including receipts whose owners have since removed their sites.
async function scan(query: Query, consume: (doc: QueryDocumentSnapshot) => void) {
  const documents = query.stream() as AsyncIterable<unknown>;
  for await (const snapshot of documents) consume(snapshot as QueryDocumentSnapshot);
}

async function readReport() {
  const { auth, db } = admin();
  const at = Date.now();
  const report = collectReport(at);
  const people = new Map<string, AccountActivity>();
  function person(id: string) {
    if (!people.has(id)) people.set(id, {});
    return people.get(id)!;
  }
  async function accounts() {
    let cursor: string | undefined;
    do {
      const page = await auth.listUsers(1000, cursor);
      for (const { uid, metadata, disabled } of page.users) {
        const row = person(uid);
        row.created = Date.parse(metadata.creationTime);
        row.login = Date.parse(metadata.lastSignInTime);
        row.disabled = disabled;
      }
      cursor = page.pageToken;
    } while (cursor);
  }
  await Promise.all([
    accounts(),
    scan(db.collection("sites").select("status", "accessUntil", "firstPublishedAt", "savedAt", "publishedAt", "statsEnabled"),
      doc => { person(doc.id).site = doc.data() as AccountActivity["site"]; }),
    scan(db.collection("subscriptions").select("start", "end", "paidUntil", "plan", "suspended", "renew", "cancelledAt", "trialAt"),
      doc => { person(doc.id).sub = doc.data() as AccountActivity["sub"]; }),
    scan(db.collection("billingConsents").where("mode", "==", "live")
      .select("mode", "due", "policy", "revoked", "error", "pending", "checkAt", "monthlyKRW"),
      doc => { person(doc.id).consent = doc.data() as AccountActivity["consent"]; }),
    scan(db.collection("agreements").select("version"), doc => { person(doc.id).policy = doc.get("version"); }),
    // Only verified approvals enter billingOrders. Sandbox checkout data is separate.
    scan(db.collection("billingOrders").select("uid", "recordedAt", "amount"), doc => {
      report.order(doc.get("uid"), doc.get("recordedAt"), doc.get("amount"));
    }),
    scan(db.collectionGroup("events").select("action", "at", "refund.amount", "refund.status"), doc => {
      if (doc.ref.parent.parent?.parent.path !== "subscriptions") return;
      report.event({ at: doc.get("at"), action: doc.get("action"), refund: doc.get("refund") });
    }),
  ]);
  for (const [uid, row] of people) report.account(uid, row);
  await scan(db.collection("siteStats").select("days"), doc => {
    const row = people.get(doc.id);
    const site = row?.site;
    if (row?.created && !row.disabled && !row.sub?.suspended && site?.status === "published" &&
      site.statsEnabled && inPeriod(site, at)) report.visits(doc.get("days") ?? [], site.firstPublishedAt);
  });
  return report.finish();
}

// Deduplicate concurrent operators and period changes. Never cache raw records.
let recent: OperationsReport | undefined;
let loading: Promise<OperationsReport> | undefined;
export async function operationsReport(refresh = false) {
  if (loading) return loading;
  if (!refresh && recent && Date.now() - recent.at < 120000) return recent;
  loading = readReport();
  try {
    recent = await loading;
    return recent;
  } finally {
    loading = undefined;
  }
}
