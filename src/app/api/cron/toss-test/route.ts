import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { noStore, errorResponse } from "@/lib/server/http";
import { runTestCron } from "@/lib/server/toss-test";

export const maxDuration = 180;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(req.headers.get("authorization") ?? "");
  if (
    req.method !== "GET" ||
    !secret ||
    secret.length < 32 ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  )
    return new NextResponse(null, { status: 401, headers: noStore });
  try {
    const result = await runTestCron();
    return NextResponse.json(result, { status: result.failed ? 502 : 200, headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
