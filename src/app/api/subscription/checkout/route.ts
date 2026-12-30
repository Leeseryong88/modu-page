import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { POLICY, PRICE } from "@/lib/subscription";
import { beginRegistration, billingView, finishRegistration, subscribe, unregister } from "@/lib/server/live-billing";
import { liveConfig, probeLive } from "@/lib/server/toss-live-api";
import { CONTENT_POLICY } from "@/lib/content-policy";
import { AppError } from "@/lib/server/firebase";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";
import { actOnTest, beginTest, finishTest, readTest } from "@/lib/server/toss-test";
import { commitSite, getSite } from "@/lib/server/sites";
import { testConfig } from "@/lib/server/toss-test-api";

export const maxDuration = 120;
// Deployment health check. Accept no input, expose no credentials or provider response.
let health: { expires: number; status: Promise<number> } | undefined;
export async function HEAD() {
  if (process.env.MODU_TOSS_MODE !== "live") return new NextResponse(null, { status: 404 });
  if (!health || health.expires <= Date.now()) {
    health = { expires: Date.now() + 900000, status: probeLive().then(() => 204, () => 503) };
  }
  return new NextResponse(null, { status: await health.status, headers: { "Cache-Control": "public, s-maxage=300" } });
}

const version = z.number().int().nonnegative();
const liveCommand = z.union([
  z.object({ mode: z.literal("live"), action: z.enum(["status", "finish"]) }).strict(),
  z.object({ mode: z.literal("live"), action: z.literal("remove"), version }).strict(),
  z.object({ mode: z.literal("live"), action: z.enum(["start", "subscribe"]), version, subVersion: version,
    firstChargeAt: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.number().int().positive(), z.null()]),
    accept: z.literal(POLICY),
    monthlyKRW: z.literal(PRICE), recurring: z.literal(true) }).strict(),
]);
const command = z.union([
  z.object({ action: z.enum(["status", "finish"]) }).strict(),
  z.object({ action: z.enum(["start", "stop", "remove", "refund", "check"]), version }).strict(),
  z.object({ action: z.literal("charge"), version, accept: z.literal(POLICY) }).strict(),
  z
    .object({
      action: z.literal("publish"),
      editor: z.literal(true).optional(),
      rights: z.literal(CONTENT_POLICY),
      publishAsIs: z.literal(true).optional(),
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
    if (process.env.MODU_TOSS_MODE === "live") {
      liveConfig();
      const cmd = liveCommand.parse(await jsonBody(req));
      if (cmd.action === "start")
        return NextResponse.json(await beginRegistration(uid, cmd), { headers: noStore });
      if (cmd.action === "finish") {
        clear = true;
        const customer = req.cookies.get("mp-live-customer")?.value;
        const auth = req.cookies.get("mp-live-auth")?.value;
        if (!customer || !auth || auth.length > 300) throw new AppError(400, "카드 등록 확인 시간이 지났어요.");
        await finishRegistration(uid, customer, auth);
      } else if (cmd.action === "remove") await unregister(uid, cmd.version);
      else if (cmd.action === "subscribe") await subscribe(uid, cmd);
      res = NextResponse.json(await billingView(uid), { headers: noStore });
    } else {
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
        const saved = await commitSite(uid, site.draft, site.revision, {
          publishSlug: cmd.slug,
          trial: POLICY,
          checkoutVersion: cmd.version,
          rights: cmd.rights,
          publishAsIs: cmd.publishAsIs,
        });
        return NextResponse.json(cmd.editor ? saved : { slug: saved.slug, end: saved.accessUntil }, { headers: noStore });
      } else if ("version" in cmd) await actOnTest(subject, cmd.action, cmd.version);
      res = NextResponse.json(await readTest(subject), { headers: noStore });
    }
  } catch (e) {
    res = errorResponse(e);
  }
  if (clear)
    for (const name of process.env.MODU_TOSS_MODE === "live" ? ["mp-live-auth", "mp-live-customer"] : ["mp-test-auth", "mp-test-customer"])
      res.cookies.set(name, "", { maxAge: 0, path: "/api/subscription/checkout" });
  return res;
}
