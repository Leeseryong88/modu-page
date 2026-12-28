import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertVisitorOrigin, errorResponse, jsonBody, noStore } from "@/lib/server/http";
import { recordVisit } from "@/lib/server/visit-stats";
import { validPermit } from "@/lib/server/view-permit";
import { visitParts } from "@/lib/visit-stats";
import { slugError } from "@/lib/schema";

export const runtime = "nodejs";
const visit = z
  .object({
    proof: z.string().max(60),
    view: z.boolean(),
    first: z.boolean(),
    phone: z.boolean(),
    parts: z.array(z.enum(visitParts)).max(visitParts.length),
  })
  .strict()
  .refine((v) => !v.first || v.view);

// Bound bursts before accessing Firestore. This is a local overload guard,
// not a distributed quota or a count of unique individuals.
let reset = 0;
const counts = new Map<string, number>();
function allowed(slug: string, now: number) {
  if (now >= reset) {
    reset = now + 10000;
    counts.clear();
  }
  const n = counts.get(slug) ?? 0;
  if (n >= 80 || counts.size > 2000) return false;
  counts.set(slug, n + 1);
  return true;
}
const done = (status: number) => new NextResponse(null, { status, headers: noStore });
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    assertVisitorOrigin(req, slug);
    if (req.headers.get("dnt") === "1" || req.headers.get("sec-gpc") === "1") return done(204);
    if (
      Number(req.headers.get("content-length")) > 1024 ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      return done(400);
    if (slugError(slug)) return done(400);
    const { proof, ...event } = visit.parse(await jsonBody(req));
    if (!validPermit(slug, proof)) return done(403);
    if (!allowed(slug, Date.now())) return done(429);
    await recordVisit(slug, event);
    return done(204);
  } catch (e) {
    return errorResponse(e);
  }
}
