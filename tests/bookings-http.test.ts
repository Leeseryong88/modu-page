import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoGoogleAccount } from "../scripts/demo-google.mjs";
import { agree } from "@/lib/server/subscriptions";
import { admin } from "@/lib/server/firebase";
import { EMPTY_CONTENT } from "@/lib/schema";
import { blankEvent } from "@/lib/schedule";
import { bookingKey } from "@/lib/booking-details";

const base = process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000";
type Account = { idToken: string; localId: string };
let owner: Account, other: Account;
const slug = "booking-" + crypto.randomUUID().slice(0, 8);
const publicPath = "/api/public/bookings/" + slug,
  dashboard = "/api/bookings";
const event = { ...blankEvent("2042-01-12", "booking"), title: "도예 기초 수업", bookingCapacity: 2 };
const content = { ...EMPTY_CONTENT, name: "도예 공방", schedule: [event], scheduleView: "calendar" };
const input = {
  requestId: crypto.randomUUID(),
  eventId: event.id,
  eventKey: bookingKey(event),
  name: "테스트 신청",
  phone: "010-0000-0000",
  people: 1,
  message: "요청 사항",
  consent: true,
  website: "",
};
function send(path: string, method = "GET", body?: unknown, user?: Account, origin = base) {
  return fetch(base + path, {
    method,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(user && { Authorization: "Bearer " + user.idToken }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}
beforeAll(async () => {
  if (
    process.env.FIREBASE_PROJECT_ID !== "demo-woori" ||
    !/^127\.0\.0\.1:8(0|1)80$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "") ||
    !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)
  )
    throw Error("Local test only");
  [owner, other] = await Promise.all(
    [1, 2].map(() => demoGoogleAccount("book-" + crypto.randomUUID() + "@example.test")),
  );
  await Promise.all([agree(owner.localId), agree(other.localId)]);
  await admin()
    .db.doc("publicSites/" + slug)
    .set({ slug, ownerId: owner.localId, content });
});
afterAll(async () => {
  if (!owner || !other) return;
  const { db, auth } = admin();
  await db.doc("publicSites/" + slug).delete();
  await db.recursiveDelete(db.doc("bookingBoxes/" + owner.localId));
  for (const user of [owner, other]) {
    await db.recursiveDelete(db.doc("agreements/" + user.localId));
    await auth.deleteUser(user.localId);
  }
});

describe("예약 HTTP", () => {
  it("사이트와 예약이 없어도 예약 관리 메뉴를 제공한다", async () => {
    const menu = await send(dashboard + "?view=menu", "GET", undefined, other);
    expect(menu.status).toBe(200);
    expect(await menu.json()).toEqual({ enabled: true, pending: 0 });
  });
  it("로그인하지 않아도 남은 자리만 보이고 소유자 경로는 보호한다", async () => {
    const response = await send(publicPath);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.json())[event.id]).toMatchObject({ state: "open", remaining: 2 });
    expect((await send(dashboard)).status).toBe(401);
    expect((await send(dashboard + "?view=menu")).status).toBe(401);
    expect((await send(dashboard, "PATCH", {})).status).toBe(401);
    expect((await send(dashboard + "?uid=" + owner.localId, "GET", undefined, other)).status).toBe(400);
  });
  it("동의 없는 신청, 잘못된 출처와 비공개 필드 주입을 거부한다", async () => {
    for (const patch of [{ consent: false }, { website: "text" }, { uid: owner.localId }, { people: 0 }]) {
      expect((await send(publicPath, "POST", { ...input, ...patch })).status).toBe(400);
    }
    expect((await send(publicPath, "POST", input, undefined, "https://example.test")).status).toBe(403);
    expect((await send(dashboard, "PATCH", {}, owner, "https://example.test")).status).toBe(403);
  });
  it("같은 신청을 재시도하고 다른 계정을 차단한 뒤 확정과 취소, 삭제를 거친다", async () => {
    const first = await send(publicPath, "POST", input);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true, id: input.requestId });
    expect((await send(publicPath, "POST", input)).status).toBe(200);
    const menu = await send(dashboard + "?view=menu", "GET", undefined, owner);
    expect(await menu.json()).toEqual({ enabled: true, pending: 1 });
    const seats = dashboard + "?view=seats";
    expect((await send(seats)).status).toBe(401);
    const totals = await send(seats, "GET", undefined, owner);
    expect(totals.headers.get("cache-control")).toContain("no-store");
    expect(await totals.json()).toEqual({ [event.id]: input.people });
    expect(await (await send(seats, "GET", undefined, other)).json()).toEqual({});
    const result = await (await send(dashboard, "GET", undefined, owner)).json();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ status: "pending", name: input.name });
    const publicResponse = await send(publicPath);
    const publicData = await publicResponse.json();
    expect(publicData[event.id].remaining).toBe(1);
    expect(JSON.stringify(publicData)).not.toContain(input.phone);
    const change = { action: "update", id: input.requestId, revision: 1, status: "confirmed", note: "확인" };
    expect((await (await send(dashboard, "GET", undefined, other)).json()).items).toEqual([]);
    expect((await send(dashboard, "PATCH", change, other)).status).toBe(404);
    expect((await send(dashboard, "PATCH", change, owner)).status).toBe(200);
    expect((await send(dashboard, "PATCH", change, owner)).status).toBe(409);
    expect(
      (await send(dashboard, "PATCH", { ...change, status: "cancelled", revision: 2 }, owner)).status,
    ).toBe(200);
    expect((await (await send(publicPath)).json())[event.id].remaining).toBe(2);
    expect(
      (await send(dashboard, "PATCH", { id: input.requestId, action: "delete", revision: 3 }, owner)).status,
    ).toBe(200);
    expect((await (await send(dashboard, "GET", undefined, owner)).json()).items).toEqual([]);
  });
});
