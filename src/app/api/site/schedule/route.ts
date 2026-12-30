import { NextRequest, NextResponse } from "next/server";
import { liveSchedule, hasSchedule, scheduleChangeSchema } from "@/lib/schedule";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { changeSchedule, getSite } from "@/lib/server/sites";
import { getPublicSite } from "@/lib/server/public-site";
import { AppError } from "@/lib/server/firebase";
import { visitorView } from "@/lib/visitor-view";

// Use the actual visitor snapshot, including suppressed sample destinations.
// Never fill missing public fields from an unpublished draft.
export async function GET(req: NextRequest) {
  try {
    const { uid } = await requireUser(req);
    const site = await getSite(uid);
    const published = site.slug && liveSchedule(site) ? await getPublicSite(site.slug) : null;
    if (!published || published.ownerId !== uid || published.slug !== site.slug || !hasSchedule(published.content))
      throw new AppError(409, "공개된 일정 영역을 찾을 수 없어요. 일정을 새로고침해 주세요.");
    return NextResponse.json(visitorView(published.content, published.exampleFields), { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}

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
