import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { START_PHOTO_LIMIT } from "@/lib/photo-plan";
import { selectionSchema } from "@/lib/template-catalog";
import { identitySchema } from "@/lib/personalize";
import { startSite } from "@/lib/server/start-site";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const user = await requireUser(req);
    const input = await jsonBody(req);
    const start = z.object({
      template: selectionSchema,
      revision: z.number().int().nonnegative(),
      replaceDraft: z.boolean().default(false),
    }).strict();
    if (input && typeof input === "object" && "template" in input) {
      const { revision, replaceDraft, template } = start.parse(input);
      const site = await startSite(user.uid, null, revision, replaceDraft, undefined, false, [], template);
      return NextResponse.json(site, { headers: noStore });
    }
    // Existing in-progress sessions can still finish with their saved answers.
    const body = z
      .object({
        exampleSlug: z.string().max(60).nullable(),
        revision: z.number().int().nonnegative(),
        identity: identitySchema.optional(),
        guided: z.boolean().optional(),
        photos: z
          .array(z.string().uuid())
          .max(START_PHOTO_LIMIT)
          .refine((ids) => new Set(ids).size === ids.length)
          .optional(),
        replaceDraft: z.boolean().default(false),
      })
      .strict()
      .parse(input);
    return NextResponse.json(
      await startSite(
        user.uid,
        body.exampleSlug,
        body.revision,
        body.replaceDraft,
        body.identity,
        body.guided,
        body.photos,
      ),
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
