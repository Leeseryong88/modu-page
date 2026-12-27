import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { testActions } from "@/lib/toss-test";
import { AppError } from "@/lib/server/firebase";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { isOperator } from "@/lib/server/subscriptions";
import { actOnTest, beginTest, finishTest, readTest } from "@/lib/server/toss-test";
import { testConfig, probeTestConnection } from "@/lib/server/toss-test-api";

export const maxDuration = 120;
const request = z.union([
  z.object({ action: z.enum(["status", "finish", "probe"]) }).strict(),
  z.object({ action: z.enum(["start", ...testActions]), version: z.number().int().nonnegative() }).strict(),
]);

export async function POST(req: NextRequest) {
  let clear = false;
  let result;
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    if (!isOperator(uid)) throw new AppError(403, "관리자로 로그인해 주세요.");
    const cmd = request.parse(await jsonBody(req));
    testConfig();
    if (cmd.action === "start")
      return NextResponse.json(await beginTest(uid, cmd.version), { headers: noStore });
    if (cmd.action === "finish") {
      clear = true;
      const customerKey = req.cookies.get("mp-test-customer")?.value;
      const authKey = req.cookies.get("mp-test-auth")?.value;
      if (!customerKey || !authKey || authKey.length > 300)
        throw new AppError(400, "카드 등록 확인 시간이 지났어요. 다시 시도해 주세요.");
      await finishTest(uid, customerKey, authKey);
    } else if (cmd.action === "probe") await probeTestConnection();
    else if ("version" in cmd) await actOnTest(uid, cmd.action, cmd.version);
    result = NextResponse.json(await readTest(uid), { headers: noStore });
  } catch (e) {
    result = errorResponse(e);
  }
  if (clear) {
    for (const name of ["mp-test-auth", "mp-test-customer"])
      result.cookies.set(name, "", { maxAge: 0, path: "/api/admin/toss-test" });
  }
  return result;
}
