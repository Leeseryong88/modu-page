import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contentSchema } from "@/lib/schema";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { saveSite } from "@/lib/server/sites";
import { CONTENT_POLICY } from "@/lib/content-policy";
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const user = await requireUser(req);
    const body = z
      .object({
        content: contentSchema,
        revision: z.number().int().nonnegative(),
        slug: z.string().max(30),
        trial: z.string().max(30).optional(),
        rights: z.literal(CONTENT_POLICY),
      })
      .strict()
      .parse(await jsonBody(req));
    return NextResponse.json(
      await saveSite(
        user.uid,
        body.content,
        body.revision,
        body.slug,
        undefined,
        undefined,
        false,
        undefined,
        body.trial,
        undefined,
        body.rights,
      ),
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
