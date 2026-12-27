import { authorizedCron } from "@/lib/server/cron";
import { NextResponse } from "next/server";
import { noStore, errorResponse } from "@/lib/server/http";
import { runTestCron } from "@/lib/server/toss-test";

export const maxDuration = 180;
export async function GET(req: Request) {
  if (!authorizedCron(req)) return new NextResponse(null, { status: 401, headers: noStore });
  try {
    const result = await runTestCron();
    return NextResponse.json(result, { status: result.failed ? 502 : 200, headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
