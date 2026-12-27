import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, requireUser, errorResponse, noStore, jsonBody } from "@/lib/server/http";
import { AppError } from "@/lib/server/firebase";
import { isOperator, change, directory } from "@/lib/server/subscriptions";
import { PRICE } from "@/lib/subscription";
const command = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("list"),
      search: z
        .string()
        .trim()
        .max(254)
        .refine((v) => !v.includes("/") || /^\/[a-z0-9-]{3,30}$/.test(v)),
      cursor: z.string().max(2048).optional(),
    })
    .strict(),
  z
    .object({
      action: z.enum(["cancel", "grant", "suspend", "restore", "approve", "reject", "settle"]),
      uid: z.string().regex(/^[\w-]{1,128}$/),
      version: z.number().int().nonnegative(),
      note: z.string().trim().min(2).max(300),
      days: z.number().int().min(1).max(365).optional(),
      amount: z.number().int().positive().max(PRICE).optional(),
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
    if (body.action === "list")
      return NextResponse.json(await directory(body.search, body.cursor), { headers: noStore });
    if (isOperator(body.uid)) throw new AppError(403, "관리자 계정은 변경할 수 없어요.");
    await change(body.uid, uid, body);
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
