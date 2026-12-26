import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { setVisitStats, visitSummary } from "@/lib/server/visit-stats";
import { slugError } from "@/lib/schema";

export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  try {
    const { uid } = await requireUser(req);
    return NextResponse.json(await visitSummary(uid), { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    const { slug, enabled } = z
      .object({ slug: z.string().refine((s) => !slugError(s)), enabled: z.boolean() })
      .strict()
      .parse(await jsonBody(req));
    await setVisitStats(uid, slug, enabled);
    return NextResponse.json({ enabled }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
