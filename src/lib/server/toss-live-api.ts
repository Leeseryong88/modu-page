import "server-only";
import { PREVIOUS_PRICE, PRICE } from "@/lib/subscription";
import { AppError } from "./firebase";

export function liveConfig() {
  const clientKey = process.env.TOSS_LIVE_CLIENT_KEY?.trim();
  const secret = process.env.TOSS_LIVE_SECRET_KEY?.trim();
  const mid = process.env.TOSS_LIVE_MID?.trim();
  if (
    process.env.MODU_TOSS_MODE !== "live" || process.env.VERCEL_ENV !== "production" ||
    process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" || process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    process.env.FIRESTORE_EMULATOR_HOST || mid !== "bill_ismyp5b85" ||
    !clientKey || !/^live_ck_[a-zA-Z0-9_-]{16,}$/.test(clientKey) ||
    !secret || !/^live_sk_[a-zA-Z0-9_-]{16,}$/.test(secret) ||
    (process.env.CRON_SECRET?.length ?? 0) < 32
  ) throw new AppError(503, "결제 연결을 확인하고 있어요. 잠시 후 다시 시도해 주세요.");
  return { clientKey, secret, mid };
}

export class BillingError extends Error {
  constructor(public code: string, public uncertain = true) { super(code); }
}

async function request(path: string, method: "POST" | "DELETE" | "GET", body?: object, id?: string) {
  const { secret } = liveConfig();
  try {
    const response = await fetch("https://api.tosspayments.com/v1/" + path, {
      method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(70000),
      headers: {
        Authorization: "Basic " + Buffer.from(secret + ":").toString("base64"),
        "Content-Type": "application/json",
        ...(id ? { "Idempotency-Key": id } : {}),
      },
      body: body && JSON.stringify(body),
    });
    if (method === "DELETE" && response.ok) return {};
    const result = await response.json();
    if (!response.ok) {
      const code = typeof result?.code === "string" && /^[A-Z0-9_]{2,85}$/.test(result.code)
        ? result.code : "RESPONSE_UNKNOWN";
      throw new BillingError(code, response.status >= 500 || [408,409,429].includes(response.status) ||
        (code === "NOT_FOUND_PAYMENT" && response.status !== 404) ||
        /DUPLICAT|PROCESSING|TIMEOUT|ALREADY|UNKNOWN|IN_PROGRESS/.test(code));
    }
    return result as Record<string, unknown>;
  } catch (e) {
    if (e instanceof BillingError) throw e;
    throw new BillingError("RESPONSE_UNKNOWN");
  }
}

export async function issueCard(customerKey: string, authKey: string) {
  const r = await request("billing/authorizations/issue", "POST", { customerKey, authKey }, "issue-" + customerKey);
  if (r.mId !== liveConfig().mid || r.customerKey !== customerKey || typeof r.billingKey !== "string" || !r.billingKey)
    throw new BillingError("INVALID_CARD_RESPONSE");
  return r.billingKey;
}

export async function deleteCard(billingKey: string) {
  try {
    await request("billing/" + encodeURIComponent(billingKey), "DELETE");
  } catch (e) {
    if (!(e instanceof BillingError && ["NOT_FOUND_BILLING_KEY", "DELETED_BILLING_KEY"].includes(e.code))) throw e;
  }
}

export async function authorizedPayment(
  orderId: string,
  card?: { customerKey: string; billingKey: string },
  expectedAmount = PRICE,
) {
  // Prior rates are only valid when reconciling a previously submitted order by GET.
  if (expectedAmount !== PRICE && (card || expectedAmount !== PREVIOUS_PRICE))
    throw new BillingError("INVALID_PAYMENT_AMOUNT");
  const result = card
    ? await request("billing/" + encodeURIComponent(card.billingKey), "POST", {
        customerKey: card.customerKey, amount: PRICE, taxFreeAmount: 0,
        orderId, orderName: "이즈마이페이지 월 구독",
      }, "pay-" + orderId)
    : await request("payments/orders/" + encodeURIComponent(orderId), "GET");
  if (result.mId !== liveConfig().mid || result.orderId !== orderId || result.totalAmount !== expectedAmount ||
      result.currency !== "KRW" || typeof result.paymentKey !== "string" || !result.paymentKey)
    throw new BillingError("INVALID_PAYMENT_RESPONSE");
  if (["CANCELED", "ABORTED", "EXPIRED"].includes(String(result.status)))
    throw new BillingError("PAYMENT_NOT_ACTIVE", false);
  if (result.status !== "DONE" || result.balanceAmount !== expectedAmount)
    throw new BillingError("PAYMENT_NOT_CONFIRMED");
  return result.paymentKey;
}

export async function probeLive() {
  try {
    await authorizedPayment("mp_check_" + crypto.randomUUID());
  } catch (e) {
    if (e instanceof BillingError && e.code === "NOT_FOUND_PAYMENT" && !e.uncertain) return;
    throw new AppError(502, "토스페이먼츠 운영 API 인증을 확인하지 못했어요.");
  }
  throw new AppError(502, "예상하지 못한 주문 조회 응답이에요.");
}
