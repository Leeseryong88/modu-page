import { NextRequest, NextResponse } from "next/server";
import { scheduleChangeSchema } from "@/lib/schedule";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { changeSchedule } from "@/lib/server/sites";

export async function PATCH(req: NextRequest) {
  try {
    assertOrigin(req);
    const user = await requireUser(req);
    const change = scheduleChangeSchema
      .refine((c) => c.action !== "save" || !c.publish || !!c.rights)
      .parse(await jsonBody(req));
    const site = await changeSchedule(user.uid, change);
    return NextResponse.json(site, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
