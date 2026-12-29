import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contentSchema } from "@/lib/schema";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { guideSchema } from "@/lib/editor-guide";
import { commitSite, getSite } from "@/lib/server/sites";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  try { const user = await requireUser(req); return NextResponse.json(await getSite(user.uid), { headers: noStore }); } catch (e) { return errorResponse(e); }
}
export async function PUT(req: NextRequest) {
  try {
    assertOrigin(req); const user = await requireUser(req);
    const { content, revision, draftSlug, guide, writeId } = z.object({
      content: contentSchema,
      revision: z.number().int().nonnegative(),
      draftSlug: z.string().max(30).optional(),
      guide: guideSchema.optional(),
      writeId: z.string().uuid().optional(),
    }).strict().parse(await jsonBody(req));
    return NextResponse.json(await commitSite(user.uid, content, revision, { draftSlug, guide, writeId }), { headers: noStore });
  } catch (e) { return errorResponse(e); }
}
