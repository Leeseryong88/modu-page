import { NextRequest } from "next/server";
import { tossReturn } from "@/lib/server/toss-return";
export function GET(req: NextRequest) {
  return tossReturn(req, false);
}
