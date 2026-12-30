import "server-only";
import { AggregateField, FieldPath, type Query } from "firebase-admin/firestore";
import type { UserRecord } from "firebase-admin/auth";
import { z } from "zod";
import type { Directory, Member, MemberFilter, Overview } from "@/lib/subscription";
import { admin, AppError } from "./firebase";
import { isOperator, summaries } from "./subscriptions";
import { freshQuotes, urgentReports } from "./quotes";

const pageSize = 25;
const week = 7 * 86400000;
const after = z.tuple([
  z.string(),
  z.union([z.number().int().nonnegative(),z.iso.datetime()]),
  z
    .string()
    .min(1)
    .max(128)
    .regex(/^[^/]+$/),
]);
const expiring = (at: number) =>
  admin()
    .db.collection("subscriptions")
    .where("end", ">", at)
    .where("end", "<=", at + week);

export async function overview(at = Date.now()): Promise<Overview> {
  const { db } = admin();
  const count = async (q: Query) => (await q.count().get()).data().count;
  const refunds = async (status: "pending" | "approved") =>
    (
      await db
        .collection("refundRequests")
        .where("status", "==", status)
        .orderBy("amount")
        .aggregate({ count: AggregateField.count(), amount: AggregateField.sum("amount") })
        .get()
    ).data();
  const subs = db.collection("subscriptions");
  const [members, trials, restricted, ending, pending, approved, newQuotes, newReports, priorityReports, pendingSupport] = await Promise.all([
    count(db.collection("agreements")),
    count(subs.where("trialAt", ">", 0)),
    count(subs.where("suspended", "==", true)),
    count(expiring(at)),
    refunds("pending"),
    refunds("approved"),
    count(freshQuotes(at)),
    count(freshQuotes(at,true)),
    count(urgentReports(at)),
    count(db.collection("supportTickets").where("pendingAt", ">", 0)),
  ]);
  return {
    at,
    members,
    trials,
    restricted,
    ending,
    pending: pending.count,
    pendingAmount: pending.amount,
    approved: approved.count,
    approvedAmount: approved.amount,
    pendingSupport,
    newQuotes,
    newReports,
    priorityReports,
  };
}

function source(
  filter: Exclude<MemberFilter, "all">,
  at: number,
): {
  q: Query;
  field?: string;
  direction?: "asc" | "desc";
} {
  const { db } = admin();
  const subs = db.collection("subscriptions");
  switch (filter) {
    case "sites":
      return { q:db.collection("sites").where("publishedAt",">","").select("publishedAt"),field:"publishedAt",direction:"desc" };
    case "members":
      return { q: db.collection("agreements"), field: "at", direction: "desc" };
    case "trials":
      return { q: subs.where("trialAt", ">", 0), field: "trialAt", direction: "desc" };
    case "restricted":
      return { q: subs.where("suspended", "==", true) };
    case "ending":
      return { q: expiring(at), field: "end" };
    case "trial":
    case "support":
    case "paid":
      return { q: subs.where("plan", "==", filter).where("end", ">", at), field: "end" };
    default:
      return {
        q: db.collection("refundRequests").where("status", "==", filter),
        field: "requested",
      };
  }
}

// Sort and page the full matching set on the server. Include the document ID
// to preserve ties even when the last row changes status between requests.
async function filtered(filter: Exclude<MemberFilter, "all">, cursor?: string) {
  const { q, field, direction = "asc" } = source(filter, Date.now());
  let query = (field ? q.orderBy(field, direction) : q).orderBy(FieldPath.documentId(), direction);
  if (cursor) {
    let raw: unknown;
    try {
      raw = JSON.parse(cursor);
    } catch {
      raw = null;
    }
    const result = after.safeParse(raw);
    if (!result.success || result.data[0] !== filter)
      throw new AppError(400, "목록을 처음부터 다시 열어 주세요.");
    const [, value, uid] = result.data;
    if ((filter === "sites") !== (typeof value === "string")) throw new AppError(400, "목록을 처음부터 다시 열어 주세요.");
    query = field ? query.startAfter(value, uid) : query.startAfter(uid);
  }
  const page = await query.limit(pageSize + 1).get();
  const docs = page.docs.slice(0, pageSize);
  const last = docs.at(-1);
  const next =
    page.size > pageSize && last ? JSON.stringify([filter, field ? last.get(field) : 0, last.id]) : undefined;
  const byUid = new Map<string, UserRecord>();
  if (docs.length) {
    const batch = await admin().auth.getUsers(docs.map(({ id }) => ({ uid: id })));
    for (const user of batch.users) byUid.set(user.uid, user);
  }
  const users = docs.flatMap(({ id }) => byUid.get(id) ?? []);
  return { users, next };
}

async function lookup(search: string) {
  const { auth, db } = admin();
  try {
    if (search.startsWith("/")) {
      const owner = (await db.doc("slugs/" + search.slice(1)).get()).data()?.ownerId;
      return owner ? [await auth.getUser(owner)] : [];
    }
    return [search.includes("@") ? await auth.getUserByEmail(search) : await auth.getUser(search)];
  } catch (e) {
    if (
      ["auth/user-not-found", "auth/invalid-email", "auth/invalid-uid"].includes((e as { code: string }).code)
    )
      return [];
    throw e;
  }
}

export async function directory(
  search: string,
  cursor?: string,
  filter: MemberFilter = "all",
): Promise<Directory> {
  const { auth, db } = admin();
  let users: UserRecord[], next: string | undefined;
  if (search) {
    users = await lookup(search);
  } else if (filter === "all") {
    const page = await auth.listUsers(pageSize, cursor);
    users = page.users;
    next = page.pageToken;
  } else {
    ({ users, next } = await filtered(filter, cursor));
  }
  const [rows, logs] = await Promise.all([
    summaries(users.map((u) => u.uid)),
    search && users.length
      ? db
          .collection("subscriptions/" + users[0].uid + "/events")
          .orderBy("at", "desc")
          .limit(30)
          .get()
      : undefined,
  ]);
  const items: Member[] = users.map((u, i) => ({
    ...rows[i],
    email: u.email ?? "",
    disabled: u.disabled,
    created: u.metadata.creationTime,
    lastLogin: u.metadata.lastSignInTime || "",
  }));
  if (logs)
    items[0].history = logs.docs.map((d) => {
      const { actor, action, at, note, period } = d.data();
      return { actor, action, at, note, period };
    });
  return { items, next };
}

// Notes are operator-only events. Do not change an entitlement or invalidate a
// member's pending cancellation just because support left a note.
export async function addNote(uid: string, actor: string, note: string, id: string) {
  if (!isOperator(actor) || isOperator(uid)) throw new AppError(403, "처리 권한을 확인해 주세요.");
  const { db, auth } = admin();
  await auth.getUser(uid);
  const event = db.doc("subscriptions/" + uid + "/events/note-" + id);
  await db.runTransaction(async (tx) => {
    const existing = await tx.get(event);
    if (existing.exists) {
      if (existing.get("actor") === actor && existing.get("note") === note) return;
      throw new AppError(409, "이미 저장된 메모입니다. 다시 확인해 주세요.");
    }
    tx.create(event, { actor, action: "내부 메모", at: Date.now(), note });
  });
}
