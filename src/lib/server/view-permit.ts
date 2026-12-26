import { createHmac, timingSafeEqual } from "node:crypto";

// A short-lived proof of a rendered site. No visitor identifier is issued.
// Domain separation keeps this purpose distinct from inquiry rate limits.
const TTL = 60 * 60 * 1000;
function signature(slug: string, expiry: number) {
  const key = process.env.INQUIRY_RATE_LIMIT_SECRET;
  if (!key || key.length < 32) return;
  return createHmac("sha256", key)
    .update("modu:visits:v1:" + slug + ":" + expiry)
    .digest("base64url");
}
export function viewPermit(slug: string, now = Date.now()) {
  const expiry = Math.ceil((now + TTL) / 60000) * 60000;
  const mac = signature(slug, expiry);
  return mac ? expiry + "." + mac : null;
}
export function validPermit(slug: string, proof: string, now = Date.now()) {
  if (!/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(proof)) return false;
  const expiry = Number(proof.slice(0, 13));
  if (expiry <= now || expiry > now + TTL + 60000) return false;
  const mac = signature(slug, expiry);
  return !!mac && timingSafeEqual(Buffer.from(proof.slice(14)), Buffer.from(mac));
}
