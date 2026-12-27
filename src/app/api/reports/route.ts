import { NextRequest, NextResponse } from "next/server";
import { assertOrigin, errorResponse, jsonBody, noStore } from "@/lib/server/http";
import { reportInput, submitQuote } from "@/lib/server/quotes";
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const input = reportInput.parse(await jsonBody(req));
    return NextResponse.json(await submitQuote(input), { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
