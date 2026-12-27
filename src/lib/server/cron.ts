import "server-only";
import { timingSafeEqual } from "node:crypto";

export function authorizedCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (req.method !== "GET" || !secret || secret.length < 32) return false;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(req.headers.get("authorization") ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
