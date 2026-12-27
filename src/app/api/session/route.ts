import { NextRequest, NextResponse } from "next/server";
import { admin, AppError } from "@/lib/server/firebase";
import { assertOrigin, errorResponse, authenticate, noStore } from "@/lib/server/http";
import { agree, agreement, isOperator } from "@/lib/server/subscriptions";
import { POLICY } from "@/lib/subscription";
import { z } from "zod";
export async function POST(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await authenticate(req);
    const text = await req.text();
    if (text) {
      if (text.length > 1024) throw new AppError(400, "동의 내용을 확인해 주세요.");
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new AppError(400, "동의 내용을 확인해 주세요.");
      }
      z.object({
        terms: z.literal(true),
        privacy: z.literal(true),
        age14: z.literal(true),
        version: z.literal(POLICY),
      })
        .strict()
        .parse(parsed);
      await agree(uid);
    }
    if ((await agreement(uid).get()).data()?.version !== POLICY)
      return NextResponse.json({ agreed: false }, { headers: noStore });
    const token = req.headers.get("authorization")!.slice(7);
    const expiresIn = 5 * 24 * 60 * 60 * 1000;
    const session = await admin().auth.createSessionCookie(token, { expiresIn });
    const res = NextResponse.json({ ok: true, agreed: true, admin: isOperator(uid) }, { headers: noStore });
    res.cookies.set("__session", session, {
      httpOnly: true,
      secure: new URL(req.url).protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: expiresIn / 1000,
    });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
export async function DELETE(req: NextRequest) {
  try {
    assertOrigin(req);
    const res = NextResponse.json({ ok: true });
    res.cookies.delete("__session");
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
