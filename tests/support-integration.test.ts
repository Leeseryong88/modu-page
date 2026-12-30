import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminApp } from "@/lib/server/admin-app";
import { admin } from "@/lib/server/firebase";
import { handleSupport } from "@/lib/server/support";
import { overview } from "@/lib/server/operator";
import type { SupportPage } from "@/lib/support";

const project = "demo-woori-help-" + crypto.randomUUID().slice(0, 8);
const user = () => ({
  uid: crypto.randomUUID(),
  email: crypto.randomUUID() + "@example.test",
  email_verified: true,
});
const manager = user();
const manager2 = user();

beforeAll(() => {
  const port = process.env.MODU_CLOUD_EMULATORS === "1" ? "8180" : "8080";
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:" + port) throw Error("Use the local emulator");
  Object.assign(process.env, {
    FIREBASE_PROJECT_ID: project,
    FIREBASE_STORAGE_BUCKET: project + ".appspot.com",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    MODU_ADMIN_UIDS: manager.uid + "," + manager2.uid,
  });
  expect(adminApp().options.projectId).toBe(project);
});
afterAll(async () => {
  if (
    process.env.FIREBASE_PROJECT_ID !== project ||
    !process.env.FIRESTORE_EMULATOR_HOST?.startsWith("127.0.0.1:")
  )
    return;
  const { db } = admin();
  if (adminApp().options.projectId !== project) return;
  for (const path of ["supportTickets", "supportInboxes"]) {
    await db.recursiveDelete(db.collection(path));
    expect((await db.collection(path).limit(1).get()).empty).toBe(true);
  }
  expect((await db.collectionGroup("tickets").limit(1).get()).empty).toBe(true);
});

const question = () => ({
  action: "ask",
  id: crypto.randomUUID(),
  category: "구독·결제",
  subject: "  구독 시작일  ",
  question: "첫 달은 언제부터인가요?",
});
const list = (owner: ReturnType<typeof user>, request: unknown = { action: "list" }) =>
  handleSupport(owner, request) as Promise<SupportPage>;
const queue = (filter: string) => list(manager, { action: "queue", filter });

describe("고객센터 문의와 답변", () => {
  it("문의자와 운영자에게만 보이고 다른 회원은 목록·답변·읽음에 접근할 수 없다", async () => {
    const a = user(),
      b = user(),
      q = question();
    await handleSupport(a, q);
    await expect(handleSupport(b, q)).rejects.toMatchObject({ status: 409 });
    expect((await list(b)).tickets).toEqual([]);
    const mine = (await list(a)).tickets[0];
    expect(mine).toMatchObject({ id: q.id, subject: "구독 시작일", unread: false });
    expect(mine).not.toHaveProperty("sender");
    expect(mine).not.toHaveProperty("ownerId");
    expect((await queue("pending")).tickets[0]).toMatchObject({ sender: a.email, id: q.id });
    expect((await overview()).pendingSupport).toBe(1);
    const answer = { action: "answer", id: q.id, answer: "접수일을 알려 드립니다." };
    for (const actor of [a, b]) {
      await expect(handleSupport(actor, { action: "queue", filter: "all" })).rejects.toMatchObject({
        status: 403,
      });
      await expect(handleSupport(actor, answer)).rejects.toMatchObject({ status: 403 });
    }
    await handleSupport(manager, answer);
    expect((await queue("pending")).tickets).toEqual([]);
    expect((await overview()).pendingSupport).toBe(0);
    expect((await queue("answered")).tickets[0].answer).toBe(answer.answer);
    const response = (await list(a)).tickets[0];
    expect(response).toMatchObject({ answer: answer.answer, unread: true });
    expect(response).not.toHaveProperty("answeredBy");
    expect(await handleSupport(a, { action: "unread" })).toEqual({ count: 1 });
    expect((await list(a, { action: "list", onlyUnread: true })).tickets.map((t) => t.id)).toEqual([q.id]);
    expect(await handleSupport(b, { action: "unread" })).toEqual({ count: 0 });
    const read = { action: "read", id: q.id };
    await expect(handleSupport(b, read)).rejects.toMatchObject({ status: 404 });
    await handleSupport(a, read);
    await handleSupport(a, read);
    await handleSupport(manager, answer);
    expect(await handleSupport(a, { action: "unread" })).toEqual({ count: 0 });
    expect((await list(a, { action: "list", onlyUnread: true })).tickets).toEqual([]);
    expect((await list(a)).tickets[0]).toMatchObject({ answer: answer.answer, unread: false });
  });
  it("중복 접수와 동시 답변은 하나만 처리하고 기존 메시지를 덮어쓰지 않는다", async () => {
    const a = user(),
      q = question();
    await Promise.all([handleSupport(a, q), handleSupport(a, q)]);
    expect((await list(a)).tickets).toHaveLength(1);
    await expect(handleSupport(a, { ...q, question: "다른 질문" })).rejects.toMatchObject({ status: 409 });
    const answers = await Promise.allSettled([
      handleSupport(manager, { action: "answer", id: q.id, answer: "첫 답변" }),
      handleSupport(manager2, { action: "answer", id: q.id, answer: "다른 답변" }),
    ]);
    expect(answers.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(answers.find((a) => a.status === "rejected")?.reason).toMatchObject({ status: 409 });
    expect((await list(a)).tickets[0].answer).toBe(
      answers[0].status === "fulfilled" ? "첫 답변" : "다른 답변",
    );
  });
  it("내용이 없거나 수신자·운영자·작성일을 조작한 요청을 거절한다", async () => {
    const a = user(),
      q = question();
    for (const fields of [
      { category: "무효" },
      { ownerId: manager.uid },
      { email: a.email },
      { createdAt: 123 },
      { subject: "제목\n본문" },
      { question: " " },
      { question: "가".repeat(3001) },
      { subject: "가".repeat(81) },
      { answer: "가짜 답변" },
      { id: "path/to/another" },
    ])
      await expect(handleSupport(a, { ...q, ...fields })).rejects.toMatchObject({ name: "ZodError" });
    await expect(handleSupport(manager, { action: "answer", id: q.id, answer: "   " })).rejects.toMatchObject(
      { name: "ZodError" },
    );
    await expect(
      handleSupport(manager, { action: "answer", id: q.id, answer: "확인" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(handleSupport(a, { action: "list", uid: manager.uid })).rejects.toMatchObject({
      name: "ZodError",
    });
    expect((await list(a)).tickets).toEqual([]);
  });
  it("접수 제한이 재시도를 막지 않고, 시간이 같은 문의도 빠짐없이 조회한다", async () => {
    const a = { ...user(), email_verified: false },
      ticket = question();
    await handleSupport(a, ticket);
    for (let i = 1; i < 10; i++) await handleSupport(a, question());
    await handleSupport(a, ticket);
    await expect(handleSupport(a, question())).rejects.toMatchObject({ status: 429 });
    const inbox = admin().db.doc("supportInboxes/" + a.uid);
    await inbox.update({ since: Date.now() - 601000 });
    for (let i = 0; i < 4; i++) await handleSupport(a, question());
    const entries = await inbox.collection("tickets").get();
    const fixed = Date.now();
    const batch = admin().db.batch();
    for (const entry of entries.docs) {
      batch.update(entry.ref, { createdAt: fixed });
      batch.update(admin().db.doc("supportTickets/" + entry.id), { createdAt: fixed, pendingAt: fixed });
    }
    await batch.commit();
    const own = await list(a);
    expect(own.tickets).toHaveLength(12);
    const ownNext = await list(a, { action: "list", cursor: own.next });
    expect(ownNext.next).toBeUndefined();
    const pending = await queue("pending");
    const pendingNext = await list(manager, { action: "queue", filter: "pending", cursor: pending.next });
    const items = [...pending.tickets, ...pendingNext.tickets];
    expect(items.map((t) => t.id)).toEqual([...own.tickets, ...ownNext.tickets].map((t) => t.id));
    expect(new Set(items.map((t) => t.id)).size).toBe(14);
    expect(items.every((t) => t.sender === "이메일 미확인")).toBe(true);
  });
});
