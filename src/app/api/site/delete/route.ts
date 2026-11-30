import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { deleteSite } from "@/lib/server/sites";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try { assertOrigin(req); const user = await requireUser(req); const { revision } = z.object({ revision: z.number().int().nonnegative() }).strict().parse(await jsonBody(req)); return NextResponse.json(await deleteSite(user.uid, revision), { headers: noStore }); }
  catch (e) { return errorResponse(e); }
}
