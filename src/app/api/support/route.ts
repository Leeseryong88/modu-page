import { NextRequest, NextResponse } from "next/server";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { handleSupport } from "@/lib/server/support";

export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const user = await requireUser(req);
    const data = await handleSupport(user, await jsonBody(req));
    return NextResponse.json(data, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
