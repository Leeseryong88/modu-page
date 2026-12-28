import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { admin, AppError } from "@/lib/server/firebase";
import { liveConfig, probeLive } from "@/lib/server/toss-live-api";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { isOperator } from "@/lib/server/subscriptions";

export const maxDuration = 120;
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    if (!isOperator(uid)) throw new AppError(403, "관리자로 로그인해 주세요.");
    const { action } = z.object({ action: z.enum(["status", "probe"]) }).strict().parse(await jsonBody(req));
    const { mid } = liveConfig();
    if (action === "probe") await probeLive();
    const { db } = admin();
    const [last, rows] = await Promise.all([
      db.doc("billingSystem/cron").get(),
      db.collection("billingConsents").where("pending", ">", "").limit(20).get(),
    ]);
    const cron = last.exists ? { at: last.get("at"), due: last.get("due"), failed: last.get("failed") } : null;
    return NextResponse.json({ mid, cron, pending: rows.docs.map(row => row.get("pending")),
      verified: action === "probe" }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
