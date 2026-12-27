import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { admin } from "@/lib/server/firebase";
import { actOnTest, beginTest, finishTest, readTest, runTestCron } from "@/lib/server/toss-test";
import { GET } from "@/app/api/cron/toss-test/route";

let uid: string;
const mock = vi.fn();
const payment = (id: string) => ({
  paymentKey: "mock-payment",
  orderId: id,
  totalAmount: 19800,
  balanceAmount: 19800,
  status: "DONE",
  currency: "KRW",
});
beforeEach(() => {
  if (
    process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
    process.env.FIREBASE_STORAGE_EMULATOR_HOST !== "127.0.0.1:9199"
  )
    throw Error("Emulator only");
  vi.stubEnv("FIREBASE_PROJECT_ID", "demo-woori");
  vi.stubEnv("FIREBASE_STORAGE_BUCKET", "demo-woori.appspot.com");
  vi.stubEnv("NEXT_PUBLIC_USE_FIREBASE_EMULATORS", "true");
  uid = crypto.randomUUID();
  vi.stubEnv("MODU_ADMIN_UIDS", uid);
  vi.stubEnv("MODU_TOSS_MODE", "test");
  vi.stubEnv("CRON_SECRET", "s".repeat(40));
  vi.stubEnv("TOSS_TEST_CLIENT_KEY", "test_ck_" + "c".repeat(28));
  vi.stubEnv("TOSS_TEST_SECRET_KEY", "test_sk_" + "s".repeat(28));
  vi.stubGlobal("fetch", mock);
});
afterEach(() => {
  mock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function register() {
  const start = await beginTest(uid, 0);
  await expect(finishTest(uid, crypto.randomUUID(), "someone-else")).rejects.toMatchObject({ status: 409 });
  mock.mockResolvedValueOnce(
    Response.json({ customerKey: start.customerKey, billingKey: "private-mock-key" }),
  );
  await finishTest(uid, start.customerKey, "single-use");
  await expect(finishTest(uid, start.customerKey, "single-use")).rejects.toMatchObject({ status: 409 });
  expect(mock).toHaveBeenCalledTimes(1);
  const info = await readTest(uid);
  expect(info.stage).toBe("ready");
  expect(JSON.stringify(info)).not.toMatch(/billingKey|paymentKey|customerKey|private-mock-key/);
  return info;
}

it("관리자 등록과 예약 취소, Cron 중복 실행, 전액 취소 및 등록 해제는 실제 구독과 독립", async () => {
  await expect(beginTest("non-admin", 0)).rejects.toMatchObject({ status: 403 });
  const info = await register();
  await actOnTest(uid, "schedule", info.version);
  expect((await runTestCron()).due).toBe(0);
  await actOnTest(uid, "stop", (await readTest(uid)).version);
  expect((await readTest(uid)).due).toBeNull();
  await actOnTest(uid, "schedule", (await readTest(uid)).version);
  const ref = admin().db.doc("tossTestRuns/" + uid);
  await ref.update({ due: Date.now() - 50 });
  mock.mockImplementationOnce(async (_url, init) => Response.json(payment(JSON.parse(init.body).orderId)));
  const cron = () =>
    GET(
      new Request("https://localhost/api/cron/toss-test", {
        headers: { authorization: "Bearer " + "s".repeat(40) },
      }),
    );
  const results = await Promise.all([cron(), cron()]);
  expect(results.map((r) => r.status)).toEqual([200, 200]);
  expect(mock).toHaveBeenCalledTimes(2);
  const paid = await readTest(uid);
  expect(paid.stage).toBe("paid");
  expect(paid.cronAt).toBeTruthy();
  await expect(actOnTest(uid, "charge", paid.version)).rejects.toMatchObject({ status: 409 });
  mock.mockResolvedValueOnce(
    Response.json({ ...payment(paid.orderId!), balanceAmount: 0, status: "CANCELED" }),
  );
  await actOnTest(uid, "refund", paid.version);
  const canceled = await readTest(uid);
  expect(canceled.stage).toBe("refunded");
  mock.mockResolvedValueOnce(new Response(null, { status: 200 }));
  await actOnTest(uid, "remove", canceled.version);
  expect((await readTest(uid)).registered).toBe(false);
  expect((await ref.get()).data()).not.toHaveProperty("billingKey");
  for (const path of ["subscriptions/" + uid, "sites/" + uid, "billingOrders/" + paid.orderId])
    expect((await admin().db.doc(path).get()).exists).toBe(false);
});
it("권한이 사라진 관리자 예약은 실행하지 않음", async () => {
  const info = await register();
  await actOnTest(uid, "schedule", info.version);
  await admin()
    .db.doc("tossTestRuns/" + uid)
    .update({ due: Date.now() - 50 });
  vi.stubEnv("MODU_ADMIN_UIDS", "");
  expect((await runTestCron()).failed).toBe(0);
  expect(mock).toHaveBeenCalledTimes(1);
  expect((await readTest(uid)).due).toBeNull();
});
it("승인 응답 유실 시 같은 주문을 조회한 후 복구", async () => {
  const info = await register();
  mock.mockRejectedValueOnce(new Error("timeout"));
  await expect(actOnTest(uid, "charge", info.version)).rejects.toMatchObject({ status: 502 });
  const status = await readTest(uid);
  expect(status.stage).toBe("unknown");
  await expect(actOnTest(uid, "charge", status.version)).rejects.toMatchObject({ status: 409 });
  mock.mockResolvedValueOnce(Response.json(payment(status.orderId!)));
  await actOnTest(uid, "check", status.version);
  expect((await readTest(uid)).stage).toBe("paid");
  expect(mock.mock.calls[2][1].method).toBe("GET");
});
