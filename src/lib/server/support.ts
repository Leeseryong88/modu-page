import "server-only";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import {
  supportCategories,
  supportBodyLimit,
  supportPageSize,
  supportSubjectLimit,
  type SupportQuestion,
  type SupportPage,
  type SupportFilter,
  type SupportCursor,
  type SupportTicket,
} from "@/lib/support";
import { admin, AppError } from "./firebase";
import { isOperator } from "./subscriptions";

const ticketId = z.uuid();
const cursor = z.object({ at: z.number().int().positive(), id: ticketId }).strict().optional();
const message = z.string().trim().min(1).max(supportBodyLimit);
const command = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("ask"),
      id: ticketId,
      category: z.enum(supportCategories),
      subject: z
        .string()
        .trim()
        .min(1)
        .max(supportSubjectLimit)
        .regex(/^[^\r\n]+$/),
      question: message,
    })
    .strict(),
  z.object({ action: z.literal("list"), onlyUnread: z.boolean().optional(), cursor }).strict(),
  z.object({ action: z.literal("unread") }).strict(),
  z.object({ action: z.literal("read"), id: ticketId }).strict(),
  z.object({ action: z.literal("queue"), filter: z.enum(["pending", "answered", "all"]), cursor }).strict(),
  z.object({ action: z.literal("answer"), id: ticketId, answer: message }).strict(),
]);

type Actor = { uid: string; email?: string; email_verified?: boolean };
type TicketData = SupportQuestion & {
  ownerId: string;
  email: string;
  createdAt: number;
  pendingAt?: number;
  answeredAt?: number;
  answeredBy?: string;
  answer?: string;
};
const tickets = () => admin().db.collection("supportTickets");
const inbox = (uid: string) => admin().db.collection("supportInboxes").doc(uid);
const entries = (uid: string) => inbox(uid).collection("tickets");
const missing = () => new AppError(404, "문의를 찾을 수 없어요. 목록을 새로고침해 주세요.");

// Each ticket has one private owner index entry. It contains timestamps only.
// Ordering each inbox by one timestamp also works without a composite index.
async function ask(user: Actor, id: string, input: SupportQuestion) {
  const box = inbox(user.uid);
  const ref = tickets().doc(id);
  await admin().db.runTransaction(async (tx) => {
    const [existing, limit] = await tx.getAll(ref, box);
    if (existing.exists) {
      const previous = existing.data() as TicketData;
      if (
        previous.ownerId === user.uid &&
        previous.category === input.category &&
        previous.subject === input.subject &&
        previous.question === input.question
      )
        return;
      throw new AppError(409, "이미 접수된 문의예요. 내 문의에서 접수 내용을 확인해 주세요.");
    }
    const now = Date.now();
    const last = limit.data();
    const recent = last && last.since > now - 10 * 60_000;
    if (recent && last.count >= 10)
      throw new AppError(429, "짧은 시간에 문의가 많았어요. 10분 뒤에 다시 시도해 주세요.");
    const ticket: TicketData = {
      ...input,
      ownerId: user.uid,
      email: user.email_verified && user.email ? user.email : "",
      createdAt: now,
      pendingAt: now,
    };
    tx.create(ref, ticket);
    tx.create(entries(user.uid).doc(id), { createdAt: now });
    tx.set(box, recent ? { since: last.since, count: last.count + 1 } : { since: now, count: 1 });
  });
}

async function reply(uid: string, id: string, answer: string) {
  const ref = tickets().doc(id);
  await admin().db.runTransaction(async (tx) => {
    const ticket = (await tx.get(ref)).data() as TicketData | undefined;
    if (!ticket) throw missing();
    if (ticket.answeredAt) {
      if (ticket.answeredBy === uid && ticket.answer === answer) return;
      throw new AppError(409, "이미 답변한 문의예요. 목록을 새로고침해 주세요.");
    }
    const now = Date.now();
    tx.update(ref, { answer, answeredBy: uid, answeredAt: now, pendingAt: FieldValue.delete() });
    tx.update(entries(ticket.ownerId).doc(id), { unreadAt: now });
  });
}

async function markRead(uid: string, id: string) {
  const ref = entries(uid).doc(id);
  await admin().db.runTransaction(async (tx) => {
    const entry = await tx.get(ref);
    if (!entry.exists) throw missing();
    if (entry.get("unreadAt")) tx.update(ref, { unreadAt: FieldValue.delete() });
  });
}

async function list(
  uid: string,
  cursor?: SupportCursor,
  filter?: SupportFilter,
  onlyUnread = false,
): Promise<SupportPage> {
  const order = onlyUnread
    ? "unreadAt"
    : filter === "pending"
      ? "pendingAt"
      : filter === "answered"
        ? "answeredAt"
        : "createdAt";
  const size = supportPageSize;
  let query = (filter ? tickets() : entries(uid))
    .orderBy(order, "desc")
    .orderBy(FieldPath.documentId(), "desc");
  if (cursor) query = query.startAfter(cursor.at, cursor.id);
  const { docs } = await query.limit(size + 1).get();
  const page = docs.slice(0, size);
  const last = page.at(-1);
  const records =
    filter || !page.length ? page : await admin().db.getAll(...page.map((doc) => tickets().doc(doc.id)));
  const unread = new Set(filter ? [] : page.filter((doc) => doc.get("unreadAt")).map((doc) => doc.id));
  const items: SupportTicket[] = [];
  for (const snapshot of records) {
    const data = snapshot.data() as TicketData | undefined;
    if (!data || (!filter && data.ownerId !== uid)) continue;
    items.push({
      id: snapshot.id,
      category: data.category,
      subject: data.subject,
      question: data.question,
      createdAt: data.createdAt,
      ...(data.answeredAt ? { answeredAt: data.answeredAt, answer: data.answer } : {}),
      ...(filter ? { sender: data.email || "이메일 미확인" } : { unread: unread.has(snapshot.id) }),
    });
  }
  return {
    tickets: items,
    ...(last && docs.length > size ? { next: { at: last.get(order), id: last.id } } : {}),
  };
}

export async function handleSupport(user: Actor, raw: unknown) {
  const request = command.parse(raw);
  const { uid } = user;
  if ((request.action === "queue" || request.action === "answer") && !isOperator(uid))
    throw new AppError(403, "관리자만 이용할 수 있어요.");
  switch (request.action) {
    case "list":
      return list(uid, request.cursor, undefined, request.onlyUnread);
    case "queue":
      return list(uid, request.cursor, request.filter);
    case "unread":
      return (await entries(uid).where("unreadAt", ">", 0).count().get()).data();
    case "ask":
      await ask(user, request.id, {
        category: request.category,
        subject: request.subject,
        question: request.question,
      });
      break;
    case "answer":
      await reply(uid, request.id, request.answer);
      break;
    case "read":
      await markRead(uid, request.id);
      break;
  }
  return { ok: true };
}
