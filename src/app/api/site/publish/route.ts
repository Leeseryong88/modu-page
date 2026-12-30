import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contentSchema } from "@/lib/schema";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { guideSchema } from "@/lib/editor-guide";
import { commitSite } from "@/lib/server/sites";
import { CONTENT_POLICY } from "@/lib/content-policy";
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const user = await requireUser(req);
    const body = z
      .object({
        content: contentSchema,
        guide: guideSchema.optional(),
        revision: z.number().int().nonnegative(),
        slug: z.string().max(30),
        trial: z.string().max(30).optional(),
        rights: z.literal(CONTENT_POLICY),
        publishAsIs: z.literal(true).optional(),
      })
      .strict()
      .parse(await jsonBody(req));
    return NextResponse.json(
      await commitSite(user.uid, body.content, body.revision, {
        publishSlug: body.slug, trial: body.trial, rights: body.rights, guide: body.guide,
        publishAsIs: body.publishAsIs,
      }),
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
