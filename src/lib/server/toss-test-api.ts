import "server-only";
import { randomUUID } from "node:crypto";
import { PREVIOUS_PRICE, PRICE } from "@/lib/subscription";
import { AppError } from "./firebase";

// Deliberately no production fallback. Never allow a live key, even with a changed mode.
export function testConfig() {
  const clientKey = process.env.TOSS_TEST_CLIENT_KEY;
  const secret = process.env.TOSS_TEST_SECRET_KEY;
  if (
    process.env.MODU_TOSS_MODE !== "test" ||
    !clientKey ||
    !secret ||
    !/^test_ck_[A-Za-z0-9_-]{16,}$/.test(clientKey) ||
    !/^test_sk_[A-Za-z0-9_-]{16,}$/.test(secret) ||
    (process.env.CRON_SECRET?.length ?? 0) < 32
  )
    throw new AppError(503, "토스 테스트 키와 예약 실행 설정을 확인해 주세요. 운영 키는 사용할 수 없어요.");
  return { clientKey, secret };
}

export class TestFailure extends Error {
  constructor(
    public code: string,
    public uncertain = true,
  ) {
    super(code);
  }
}

async function toss(path: string, method: "GET" | "POST" | "DELETE", body?: object, id?: string) {
  const { secret } = testConfig();
  try {
    const res = await fetch("https://api.tosspayments.com/v1/" + path, {
      method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(65000),
      headers: {
        Authorization: "Basic " + Buffer.from(secret + ":").toString("base64"),
        "Content-Type": "application/json",
        ...(id ? { "Idempotency-Key": id } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok && method === "DELETE") return {};
    const response = await res.json();
    if (!res.ok) {
      const code =
        typeof response?.code === "string" && /^[A-Z0-9_]{2,85}$/.test(response.code)
          ? response.code
          : "TOSS_ERROR";
      throw new TestFailure(
        code,
        res.status >= 500 ||
          [408, 409, 429].includes(res.status) ||
          /DUPLICATED|PROCESSING|TIMEOUT|ALREADY/.test(code),
      );
    }
    return response as Record<string, unknown>;
  } catch (error) {
    if (error instanceof TestFailure) throw error;
    throw new TestFailure("RESPONSE_UNKNOWN");
  }
}

export async function issueTestKey(customerKey: string, authKey: string) {
  const r = await toss(
    "billing/authorizations/issue",
    "POST",
    { customerKey, authKey },
    "issue-" + customerKey,
  );
  if (r.customerKey !== customerKey || typeof r.billingKey !== "string" || !r.billingKey)
    throw new TestFailure("INVALID_BILLING_RESPONSE");
  return r.billingKey;
}

export async function removeTestKey(key: string) {
  await toss("billing/" + encodeURIComponent(key), "DELETE");
}

function payment(r: Record<string, unknown>, orderId: string, amount = PRICE) {
  if (
    !r ||
    r.orderId !== orderId ||
    (amount !== PRICE && amount !== PREVIOUS_PRICE) ||
    r.totalAmount !== amount ||
    r.currency !== "KRW" ||
    typeof r.paymentKey !== "string" ||
    !r.paymentKey ||
    !["DONE", "CANCELED"].includes(String(r.status)) ||
    r.balanceAmount !== (r.status === "DONE" ? amount : 0)
  )
    throw new TestFailure("INVALID_PAYMENT_RESPONSE");
  return { paymentKey: r.paymentKey, stage: r.status === "DONE" ? ("paid" as const) : ("refunded" as const) };
}

export async function testCharge(orderId: string, customerKey: string, billingKey: string) {
  const r = await toss(
    "billing/" + encodeURIComponent(billingKey),
    "POST",
    {
      customerKey,
      amount: PRICE,
      orderId,
      orderName: "이즈마이페이지 구독 1개월 (테스트)",
    },
    "pay-" + orderId,
  );
  return payment(r, orderId);
}

export async function testRefund(orderId: string, paymentKey: string, amount = PRICE) {
  const r = await toss(
    "payments/" + encodeURIComponent(paymentKey) + "/cancel",
    "POST",
    { cancelReason: "이즈마이페이지 테스트 승인 전액 취소" },
    "cancel-" + orderId,
  );
  const checked = payment(r, orderId, amount);
  if (checked.paymentKey !== paymentKey || checked.stage !== "refunded")
    throw new TestFailure("INVALID_CANCEL_RESPONSE");
  return checked;
}

export async function testLookup(orderId: string, amount = PRICE) {
  return payment(await toss("payments/orders/" + encodeURIComponent(orderId), "GET"), orderId, amount);
}

// Never query any pre-existing merchant orders or expose their details.
export async function probeTestConnection() {
  try {
    await testLookup("mp_check_" + randomUUID());
  } catch (error) {
    if (error instanceof TestFailure && error.code === "NOT_FOUND_PAYMENT") return;
    const code = error instanceof TestFailure ? error.code : "RESPONSE_UNKNOWN";
    throw new AppError(502, "토스 테스트 연결을 확인하지 못했어요. (" + code + ")");
  }
  throw new AppError(502, "토스 조회 응답을 확인해 주세요.");
}
