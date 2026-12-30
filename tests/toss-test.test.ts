import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as cron } from "@/app/api/cron/billing/route";
import { GET as memberReturn } from "@/app/api/subscription/checkout/return/route";
import { POST as memberAction } from "@/app/api/subscription/checkout/route";
import { GET as callback } from "@/app/api/admin/toss-test/return/route";
import { POST } from "@/app/api/admin/toss-test/route";
import { authorizedPayment, issueCard, liveConfig, probeLive } from "@/lib/server/toss-live-api";
import {
  probeTestConnection,
  testCharge,
  testConfig,
  testRefund,
  testLookup,
  issueTestKey,
} from "@/lib/server/toss-test-api";

const url = "http://localhost:3000/api/admin/toss-test";
it("회원 결제 복귀 주소와 인증 코드는 관리자 영역과 분리하고 공개 처리를 자동 실행하지 않는다", async () => {
  const r = await memberReturn(
    new NextRequest(
      url +
        "/return?authKey=one-time&customerKey=" +
        crypto.randomUUID() +
        "&revision=9&redirect=https://example.org",
    ),
  );
  expect(r.headers.get("location")).toMatch(/\/dashboard\/subscription\/checkout\?revision=9&result=finish$/);
  expect(r.headers.get("set-cookie")).toContain("Path=/api/subscription/checkout");
  expect(r.headers.get("set-cookie")).toContain("HttpOnly");
  expect(
    (
      await memberAction(
        new NextRequest(url, { method: "POST", headers: { origin: "http://localhost:3000" } }),
      )
    ).status,
  ).toBe(401);
});
it.each(["live", "test"])("구독 관리의 %s 카드 인증은 성공·취소 모두 구독 관리에서 마친다", async (mode) => {
  vi.stubEnv("MODU_TOSS_MODE", mode);
  const source = url + "/return?manage=1&redirect=https://example.org";
  const success = await memberReturn(new NextRequest(source + "&authKey=one-time&customerKey=" + crypto.randomUUID()));
  const cancel = await memberReturn(new NextRequest(source + "&code=USER_CANCEL"));
  expect(success.headers.get("location")).toMatch(/\/dashboard\/subscription\?result=finish$/);
  expect(cancel.headers.get("location")).toMatch(/\/dashboard\/subscription\?result=cancel$/);
  expect(success.headers.get("set-cookie")).toContain("HttpOnly");
  expect(success.headers.get("set-cookie")).toContain("Path=/api/subscription/checkout");
  expect(cancel.headers.get("set-cookie")).toBeNull();
});
const mock = vi.fn();
function prepareLiveMock() {
  vi.stubEnv("MODU_TOSS_MODE", "live");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_USE_FIREBASE_EMULATORS", "false");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", undefined);
  vi.stubEnv("TOSS_LIVE_MID", "bill_ismyp5b85");
  vi.stubEnv("TOSS_LIVE_CLIENT_KEY", "live_ck_" + "c".repeat(28));
  vi.stubEnv("TOSS_LIVE_SECRET_KEY", "live_sk_" + "s".repeat(28));
}
it.each([
  ["VERCEL_ENV", "preview"], ["TOSS_LIVE_MID", "other"], ["TOSS_LIVE_SECRET_KEY", "test_sk_mock"],
  ["TOSS_LIVE_CLIENT_KEY", "test_ck_mock"], ["MODU_TOSS_MODE", "test"], ["FIRESTORE_EMULATOR_HOST", "localhost"],
])("운영 설정이 불일치하면 요청하지 않는다 %s", async (key, value) => {
  prepareLiveMock();
  vi.stubEnv(key, value);
  expect(liveConfig).toThrow();
  await expect(authorizedPayment("mp_live_mock")).rejects.toMatchObject({ status: 503 });
  expect(mock).not.toHaveBeenCalled();
});
it("운영 카드 등록은 회원 구독으로 복귀하고 인증 코드는 쿠키에만 보관한다", async () => {
  prepareLiveMock();
  const r = await memberReturn(new NextRequest(url + "/return?authKey=one-time&customerKey=" + crypto.randomUUID()));
  expect(r.headers.get("location")).toMatch(/\/dashboard\/subscription\?result=finish$/);
  expect(r.headers.get("set-cookie")).toContain("mp-live-auth=");
  expect(r.headers.get("set-cookie")).toContain("HttpOnly");
});
it.each([
  ["&publish=47", "publish=47&"],
  ["&publish=0", ""],
  ["&publish=https%3A%2F%2Fexample.org", ""],
  ["&revision=47&publish=-2", ""],
])("카드 등록 후 공개하려던 초안의 올바른 버전만 보존한다 %s", async (query, expected) => {
  prepareLiveMock();
  const callback = url + "/return?redirect=https://example.org" + query;
  for (const ok of [true, false]) {
    const reply = await memberReturn(new NextRequest(callback + (ok
      ? "&authKey=one-time&customerKey=" + crypto.randomUUID()
      : "&code=FAIL")));
    const target = new URL(reply.headers.get("location")!);
    expect(reply.status).toBe(303);
    expect(target.origin).not.toBe("https://example.org");
    expect(target.pathname).toBe("/dashboard/subscription");
    expect(target.search).toBe("?" + expected + "result=" + (ok ? "finish" : "cancel"));
    expect(reply.headers.get("referrer-policy")).toBe("no-referrer");
  }
  expect(mock).not.toHaveBeenCalled();
});
it.each(["live","test"])("편집기 카드 인증 후에는 같은 초안으로만 복귀한다 %s", async (mode) => {
  if (mode === "live") prepareLiveMock();
  const key = mode === "live" ? "publish" : "revision";
  const address = url + "/return?editor=1&redirect=https://example.org&" + key + "=";
  for (const ok of [true, false]) {
    const response = await memberReturn(new NextRequest(address + "9" + (ok
      ? "&authKey=one-time&customerKey=" + crypto.randomUUID() : "&code=FAIL")));
    const target = new URL(response.headers.get("location")!);
    expect(target.origin).not.toBe("https://example.org");
    expect(target.pathname).toBe("/dashboard/editor");
    expect(target.search).toBe("?step=5&returned=9&payment=" + mode + "&result=" + (ok ? "finish" : "cancel"));
    expect(response.headers.get("set-cookie")?.includes("HttpOnly") ?? false).toBe(ok);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  }
  for (const bad of ["0", "-1", "123abc", "https://example.org"]) {
    const invalid = await memberReturn(new NextRequest(address + bad));
    expect(invalid.headers.get("location")).not.toContain("/editor");
  }
  const admin = await callback(new NextRequest(address + "11"));
  expect(admin.headers.get("location")).toContain("/dashboard/admin/billing");
  expect(mock).not.toHaveBeenCalled();
});
it("운영 주문과 상점, 통화, 잔액이 모두 일치해야 승인한다", async () => {
  prepareLiveMock();
  const orderId = "mp_live_mock", mId = "bill_ismyp5b85";
  const card = { billingKey: "mock-card", customerKey: "mock-customer" };
  mock.mockResolvedValueOnce(Response.json({ ...card, mId }));
  expect(await issueCard(card.customerKey, "mock-code")).toBe(card.billingKey);
  const receipt = { ...valid, orderId, mId };
  mock.mockResolvedValueOnce(Response.json(receipt));
  expect(await authorizedPayment(orderId, card)).toBe(valid.paymentKey);
  expect(mock.mock.calls[1][1].headers["Idempotency-Key"]).toBe("pay-" + orderId);
  expect(JSON.parse(mock.mock.calls[1][1].body).amount).toBe(9900);
  await expect(authorizedPayment(orderId, card, 19800)).rejects.toThrow();
  expect(mock).toHaveBeenCalledTimes(2);
  const prior = { ...receipt, totalAmount: 19800, balanceAmount: 19800 };
  mock.mockResolvedValueOnce(Response.json(prior));
  expect(await authorizedPayment(orderId, undefined, 19800)).toBe(valid.paymentKey);
  expect(mock.mock.calls.at(-1)?.[1].method).toBe("GET");
  mock.mockResolvedValueOnce(Response.json(prior));
  await expect(authorizedPayment(orderId)).rejects.toThrow();
  for (const mismatch of [{ mId: "other" }, { totalAmount: 0 }, { orderId: "other" }, { currency: "USD" },
    { balanceAmount: 0 }, { status: "IN_PROGRESS" }]) {
    mock.mockResolvedValueOnce(Response.json({ ...receipt, ...mismatch }));
    await expect(authorizedPayment(orderId)).rejects.toThrow();
  }
  mock.mockResolvedValueOnce(Response.json({ code: "NOT_FOUND_PAYMENT" }, { status: 404 }));
  await probeLive();
  expect(mock.mock.calls.at(-1)?.[1].method).toBe("GET");
});
const valid = {
  orderId: "mp_test_123",
  paymentKey: "test-payment",
  status: "DONE",
  totalAmount: 9900,
  balanceAmount: 9900,
  currency: "KRW",
};
beforeEach(() => {
  vi.stubGlobal("fetch", mock);
  vi.stubEnv("MODU_TOSS_MODE", "test");
  vi.stubEnv("CRON_SECRET", "s".repeat(40));
  vi.stubEnv("TOSS_TEST_CLIENT_KEY", "test_ck_" + "c".repeat(28));
  vi.stubEnv("TOSS_TEST_SECRET_KEY", "test_sk_" + "s".repeat(28));
});
afterEach(() => {
  mock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it.each([
  ["MODU_TOSS_MODE", "live"],
  ["TOSS_TEST_CLIENT_KEY", "live_ck_fake"],
  ["TOSS_TEST_SECRET_KEY", "live_sk_fake"],
  ["CRON_SECRET", ""],
])("테스트 환경 외에는 전송하지 않음 %s", async (key, value) => {
  vi.stubEnv(key, value);
  expect(testConfig).toThrow();
  await expect(testCharge("a", "b", "c")).rejects.toMatchObject({ status: 503 });
  expect(mock).not.toHaveBeenCalled();
});
it("Cron 잘못된 인증과 HEAD를 거부", async () => {
  for (const req of [
    new Request(url),
    new Request(url, { headers: { authorization: "Bearer " + "x".repeat(40) } }),
    new Request(url, { method: "HEAD", headers: { authorization: "Bearer " + "s".repeat(40) } }),
  ]) {
    expect((await cron(req)).status).toBe(401);
  }
  vi.stubEnv("CRON_SECRET", undefined);
  expect((await cron(new Request(url, { headers: { authorization: "Bearer undefined" } }))).status).toBe(401);
});
it("타 사이트 요청과 로그인 없는 요청 거절", async () => {
  for (const [origin, code] of [
    ["https://example.org", 403],
    ["http://localhost:3000", 401],
  ] as const) {
    expect((await POST(new NextRequest(url, { method: "POST", headers: { origin } }))).status).toBe(code);
  }
});
it("콜백은 일회용 코드를 URL에서 제거하고 서버 전용 쿠키에만 전달", async () => {
  const key = crypto.randomUUID();
  const res = await callback(new NextRequest(url + "/return?authKey=example&customerKey=" + key));
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toMatch(/billing\?result=finish$/);
  expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/);
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect((await callback(new NextRequest(url + "/return?code=FAIL"))).headers.get("location")).toMatch(
    /result=cancel$/,
  );
  expect(mock).not.toHaveBeenCalled();
});
it("테스트 인증 확인은 고유한 미생성 주문만 조회", async () => {
  mock.mockResolvedValueOnce(Response.json({ code: "NOT_FOUND_PAYMENT" }, { status: 404 }));
  await probeTestConnection();
  expect(mock.mock.calls[0][0]).toMatch(/^https:\/\/api.tosspayments.com\/v1\/payments\/orders\/mp_check_/);
  expect(mock.mock.calls[0][1].method).toBe("GET");
  mock.mockResolvedValueOnce(Response.json({ code: "UNAUTHORIZED_KEY" }, { status: 401 }));
  await expect(probeTestConnection()).rejects.toMatchObject({ status: 502 });
});
it("잘못된 고객 매핑, 주문, 금액, 취소 결과를 승인하지 않음", async () => {
  mock.mockResolvedValueOnce(Response.json({ billingKey: "never", customerKey: "incorrect" }));
  await expect(issueTestKey("right", "one-time")).rejects.toMatchObject({ code: "INVALID_BILLING_RESPONSE" });
  for (const change of [
    { totalAmount: 1 },
    { orderId: "other" },
    { status: "ABORTED" },
    { balanceAmount: 10 },
    { currency: "USD" },
  ]) {
    mock.mockResolvedValueOnce(Response.json({ ...valid, ...change }));
    await expect(testCharge(valid.orderId, "customer", "bk")).rejects.toMatchObject({
      code: "INVALID_PAYMENT_RESPONSE",
    });
  }
  mock.mockResolvedValueOnce(Response.json(valid));
  await expect(testRefund(valid.orderId, valid.paymentKey)).rejects.toMatchObject({
    code: "INVALID_CANCEL_RESPONSE",
  });
});
it("이전 테스트 주문은 원금으로만 조회·취소하고 신규 승인 응답은 9,900원만 허용한다", async () => {
  const previous = { ...valid, totalAmount: 19800, balanceAmount: 19800 };
  mock.mockResolvedValueOnce(Response.json(previous));
  expect((await testLookup(previous.orderId, 19800)).stage).toBe("paid");
  mock.mockResolvedValueOnce(Response.json({ ...previous, status: "CANCELED", balanceAmount: 0 }));
  expect((await testRefund(previous.orderId, previous.paymentKey, 19800)).stage).toBe("refunded");
  mock.mockResolvedValueOnce(Response.json(previous));
  await expect(testCharge(valid.orderId, "customer", "bk")).rejects.toMatchObject({
    code: "INVALID_PAYMENT_RESPONSE",
  });
});
it("정액 승인에는 고정 멱등키, 전체 취소에는 별도 멱등키 사용", async () => {
  mock.mockResolvedValueOnce(Response.json(valid));
  expect((await testCharge(valid.orderId, "customer", "bk")).stage).toBe("paid");
  const options = mock.mock.calls[0][1];
  expect(options.headers["Idempotency-Key"]).toBe("pay-" + valid.orderId);
  expect(JSON.parse(options.body).amount).toBe(9900);
  mock.mockResolvedValueOnce(Response.json({ ...valid, status: "CANCELED", balanceAmount: 0 }));
  expect((await testRefund(valid.orderId, valid.paymentKey)).stage).toBe("refunded");
  expect(mock.mock.calls[1][1].headers["Idempotency-Key"]).toBe("cancel-" + valid.orderId);
});
