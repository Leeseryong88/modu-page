import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { checkpoint, deleteVersion, readVersion } from "@/lib/server/versions";
import { saveSite } from "@/lib/server/sites";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const { uid } = await requireUser(req);
    const id = z.uuid().parse(req.nextUrl.searchParams.get("id"));
    const { draft } = await readVersion(uid, id);
    return NextResponse.json({ draft }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    const revision = z.number().int().nonnegative();
    const body = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("keep"), revision }).strict(),
        z.object({ action: z.literal("delete"), id: z.uuid(), revision }).strict(),
        z.object({ action: z.literal("restore"), id: z.uuid(), revision }).strict(),
      ])
      .parse(await jsonBody(req));
    if (body.action === "keep")
      return NextResponse.json(await checkpoint(uid, body.revision), { headers: noStore });
    if (body.action === "delete")
      return NextResponse.json(await deleteVersion(uid, body.id, body.revision), { headers: noStore });
    const version = await readVersion(uid, body.id);
    const restored = await saveSite(
      uid,
      version.draft,
      body.revision,
      undefined,
      undefined,
      undefined,
      false,
      version,
    );
    return NextResponse.json(restored, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
