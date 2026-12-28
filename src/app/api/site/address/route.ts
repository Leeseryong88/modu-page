import { NextRequest, NextResponse } from "next/server";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { addressRequest, changeAddress } from "@/lib/server/site-address";

export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    const change = await changeAddress(uid, addressRequest.parse(await jsonBody(req)));
    return NextResponse.json(change, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
