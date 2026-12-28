import { NextRequest, NextResponse } from "next/server";
import { newSlugError } from "@/lib/domains";
import { admin, AppError } from "@/lib/server/firebase";
import { isOperator } from "@/lib/server/subscriptions";
import { errorResponse, noStore, requireUser } from "@/lib/server/http";
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req); const slug = req.nextUrl.searchParams.get("slug") || "";
    const error = newSlugError(slug); if (error) throw new AppError(400, error);
    const uid = req.nextUrl.searchParams.get("uid") || user.uid;
    if (uid !== user.uid && !isOperator(user.uid)) throw new AppError(403, "권한이 없어요.");
    const doc = await admin().db.doc(`slugs/${slug}`).get();
    return NextResponse.json({ available: !doc.exists || doc.data()?.ownerId === uid }, { headers: noStore });
  } catch (e) { return errorResponse(e); }
}
