import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { POLICY } from "@/lib/subscription";
import { CONTENT_POLICY } from "@/lib/content-policy";
import { AppError } from "@/lib/server/firebase";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { actOnTest, beginTest, finishTest, readTest } from "@/lib/server/toss-test";
import { getSite, saveSite } from "@/lib/server/sites";
import { testConfig } from "@/lib/server/toss-test-api";

export const maxDuration = 120;
const version = z.number().int().nonnegative();
const command = z.union([
  z.object({ action: z.enum(["status", "finish"]) }).strict(),
  z.object({ action: z.enum(["start", "stop", "remove", "refund", "check"]), version }).strict(),
  z.object({ action: z.literal("charge"), version, accept: z.literal(POLICY) }).strict(),
  z
    .object({
      action: z.literal("publish"),
      rights: z.literal(CONTENT_POLICY),
      version,
      accept: z.literal(POLICY),
      revision: version,
      slug: z.string().min(3).max(30),
    })
    .strict(),
]);
export async function POST(req: NextRequest) {
  let clear = false;
  let res;
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    const subject = { member: uid };
    const cmd = command.parse(await jsonBody(req));
    testConfig();
    if (cmd.action === "start")
      return NextResponse.json(await beginTest(subject, cmd.version), { headers: noStore });
    if (cmd.action === "finish") {
      clear = true;
      const customer = req.cookies.get("mp-test-customer")?.value;
      const auth = req.cookies.get("mp-test-auth")?.value;
      if (!customer || !auth || auth.length > 300)
        throw new AppError(400, "카드 등록 시간이 지났어요. 다시 등록해 주세요.");
      await finishTest(subject, customer, auth);
    } else if (cmd.action === "publish") {
      const site = await getSite(uid);
      if (!cmd.revision || site.revision !== cmd.revision || cmd.slug !== (site.slug || site.draftSlug))
        throw new AppError(409, "저장한 초안이나 주소가 바뀌었어요. 편집기에서 다시 확인해 주세요.");
      const saved = await saveSite(
        uid,
        site.draft,
        site.revision,
        cmd.slug,
        undefined,
        undefined,
        false,
        undefined,
        POLICY,
        cmd.version,
        cmd.rights,
      );
      return NextResponse.json({ slug: saved.slug, end: saved.accessUntil }, { headers: noStore });
    } else if ("version" in cmd) await actOnTest(subject, cmd.action, cmd.version);
    res = NextResponse.json(await readTest(subject), { headers: noStore });
  } catch (e) {
    res = errorResponse(e);
  }
  if (clear)
    for (const name of ["mp-test-auth", "mp-test-customer"])
      res.cookies.set(name, "", { maxAge: 0, path: "/api/subscription/checkout" });
  return res;
}
