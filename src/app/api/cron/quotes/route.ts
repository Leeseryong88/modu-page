import { NextResponse } from "next/server";
import { errorResponse, noStore } from "@/lib/server/http";
import { authorizedCron } from "@/lib/server/cron";
import { purgeQuotes } from "@/lib/server/quotes";

export async function GET(req: Request) {
  if (!authorizedCron(req)) return new NextResponse(null, { status: 401, headers: noStore });
  try {
    return NextResponse.json(await purgeQuotes(), { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
