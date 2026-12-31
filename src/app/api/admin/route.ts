import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, requireUser, errorResponse, noStore, jsonBody } from "@/lib/server/http";
import { AppError } from "@/lib/server/firebase";
import { isOperator, change } from "@/lib/server/subscriptions";
import { addNote, directory, overview } from "@/lib/server/operator";
import { operationsReport } from "@/lib/server/operations-report";
import { listQuotes, quoteList, quoteChange, updateQuote } from "@/lib/server/quotes";
import { PREVIOUS_PRICE, memberFilters, type MemberFilter } from "@/lib/subscription";
const target = z.string().regex(/^[\w-]{1,128}$/);
const reason = z.string().trim().min(2).max(300);
const command = z.discriminatedUnion("action", [
  quoteList,
  quoteChange,
  z.object({ action: z.literal("overview") }).strict(),
  z.object({ action: z.literal("analytics"), refresh: z.boolean().optional() }).strict(),
  z.object({ action: z.literal("note"), uid: target, note: reason, requestId: z.string().uuid() }).strict(),
  z.object({
    action: z.literal("setEnd"),
    uid: target,
    version: z.number().int().nonnegative(),
    note: reason,
    end: z.number().int().positive(),
    confirmShorten: z.boolean(),
  }).strict(),
  z
    .object({
      action: z.literal("list"),
      search: z
        .string()
        .trim()
        .max(254)
        .refine((v) => !v.includes("/") || /^\/[a-z0-9-]{3,30}$/.test(v)),
      cursor: z.string().max(2048).optional(),
      filter: z.enum(Object.keys(memberFilters) as [MemberFilter, ...MemberFilter[]]).default("all"),
    })
    .strict(),
  z
    .object({
      action: z.enum(["cancel", "grant", "suspend", "restore", "approve", "reject", "settle"]),
      uid: target,
      version: z.number().int().nonnegative(),
      note: reason,
      days: z.number().int().min(1).max(365).optional(),
      amount: z.number().int().positive().max(PREVIOUS_PRICE).optional(),
      payoutConfirmed: z.literal(true).optional(),
      requestId: z.string().uuid().optional(),
    })
    .strict(),
]);
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    if (!isOperator(uid)) throw new AppError(403, "관리자만 이용할 수 있어요.");
    const body = command.parse(await jsonBody(req));
    if (body.action === "quotes") return NextResponse.json(await listQuotes(body), { headers: noStore });
    if (body.action === "updateQuote")
      return NextResponse.json(await updateQuote(uid, body), { headers: noStore });
    if (body.action === "overview") return NextResponse.json(await overview(), { headers: noStore });
    if (body.action === "analytics") return NextResponse.json(await operationsReport(body.refresh), { headers: noStore });
    if (body.action === "list")
      return NextResponse.json(await directory(body.search, body.cursor, body.filter), { headers: noStore });
    if (isOperator(body.uid)) throw new AppError(403, "관리자 계정은 변경할 수 없어요.");
    if (body.action === "settle" && !body.payoutConfirmed)
      throw new AppError(400, "실제 환급이 완료됐는지 확인해 주세요.");
    if (body.action === "note") await addNote(body.uid, uid, body.note, body.requestId);
    else await change(body.uid, uid, body);
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
