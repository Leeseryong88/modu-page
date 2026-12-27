import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, requireUser, errorResponse, noStore, jsonBody } from "@/lib/server/http";
import { change, memberSummary } from "@/lib/server/subscriptions";

export async function GET(req: NextRequest) {
  try {
    const { uid } = await requireUser(req);
    return NextResponse.json(await memberSummary(uid), { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    const body = z
      .object({
        action: z.enum(["cancel", "refund"]),
        version: z.number().int().nonnegative(),
        note: z.string().trim().max(300).default(""),
      })
      .strict()
      .parse(await jsonBody(req));
    await change(uid, uid, body);
    return NextResponse.json(await memberSummary(uid), { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
