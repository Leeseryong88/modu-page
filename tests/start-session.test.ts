import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeDraftRequest, requestNewDraft, requestedDraft, clearProgress, clearStartData, interruptedGuide, readProgress, readSession, rememberSession, saveProgress } from "@/lib/start-photo";

const identity = { name: "시험용 상호", specialty: "카페", tagline: "직접 입력" };
const hour = 3_600_000;
describe("한 탭에서 시작하기", () => {
  const values = new Map<string, string>();
  beforeEach(() => {
    values.clear();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    vi.useFakeTimers();
    vi.setSystemTime(2 * hour);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("작성 중인 문구와 직접 고른 디자인은 해당 사용자만 불러온다", async () => {
    await saveProgress("owner", identity, 3, []);
    expect(readProgress("other")).toBeNull();
    expect(readProgress(null)).toBeNull();
    clearProgress("other");
    expect(readProgress("owner")).toMatchObject({ identity, manual: 3 });
    clearProgress("owner");
    expect(readProgress("owner")).toBeNull();
  });
  it("시간이 지나면 이전 입력을 보관하지 않는다", async () => {
    await saveProgress("owner", identity, null, []);
    vi.setSystemTime(3 * hour);
    expect(readProgress("owner")).toBeNull();
    expect([...values.values()].join(" ")).not.toContain(identity.name);
  });
  it("준비가 끝난 비공개 내용도 다른 사용자는 불러올 수 없다", async () => {
    const id = await rememberSession(identity, [], "owner");
    expect(readSession(id, "other")).toBeNull();
    expect(readSession(id, "owner")).toMatchObject({ id, identity, photoCount: 0 });
    expect(readSession(id, null)).toBeNull();
  });
  it("첫 로그인 전 준비한 내용은 돌아온 탭의 로그인 사용자에게 이어진다", async () => {
    const id = await rememberSession(identity, [], null);
    expect(readSession(id, "owner")?.identity).toEqual(identity);
    expect(readSession(id, "other")).toBeNull();
  });
  it("로그인을 취소하면 다시 이어 쓰고 로그인 후에는 같은 소유자만 확인한다", async () => {
    const guide = { source: "cafe", design: "trainer", step: "review", mode: "industry" } as const;
    const answer = { ...identity, preferences: { template: "헬스장" as const } };
    const id = await rememberSession(answer, [], null, guide);
    expect(interruptedGuide()).toMatchObject({ guide, id, identity: answer });
    expect(readSession(id, "owner")).toMatchObject({ guide, id, identity: answer });
    expect(interruptedGuide()).toBeNull();
    expect(readSession(id, "other")).toBeNull();
    await clearStartData("owner");
    expect(readSession(id, "owner")).toBeNull();
  });
  it("완료 직전의 보관본도 한 시간이 지난 뒤에는 불러오지 않는다", async () => {
    const id = await rememberSession(identity, [], "owner");
    vi.setSystemTime(3 * hour);
    expect(readSession(id, "owner")).toBeNull();
    expect([...values.values()].join(" ")).not.toContain(identity.name);
  });
  it("로그아웃 시 진행 중인 선택과 임시 미리보기를 함께 지운다", async () => {
    const id = await rememberSession(identity, [], "owner");
    await saveProgress("owner", identity, 6, []);
    await clearStartData("owner");
    expect(readProgress("owner")).toBeNull();
    expect(readSession(id, "owner")).toBeNull();
    expect(values.size).toBe(0);
  });
  it("빠른 입력과 업종 안내는 별도 보관하며 미완성 연락처도 같은 탭에서는 이어 쓴다", async () => {
    const position = { mode: "industry", source: "diver", design: "trainer", step: "visit" } as const;
    const value = { ...identity, name: "", preferences: { phone: "010-", template: "헬스장" as const } };
    await saveProgress("owner", identity, 1, []);
    await saveProgress("owner", value, null, [], undefined, position);
    expect(readProgress("owner", "guide")).toMatchObject({ identity: value, guide: position });
    expect(readProgress("other", "guide")).toBeNull();
    expect(readProgress("owner")?.identity).toEqual(identity);
    clearProgress("owner");
    expect(readProgress("owner", "guide")?.identity).toEqual(value);
    await clearStartData("owner");
    expect(readProgress("owner", "guide")).toBeNull();
  });
  it("같은 소유자·세션·디자인의 명시적 초안 생성은 한 번만 전달한다", async () => {
    const id = await rememberSession(identity, [], "owner");
    expect(requestedDraft(id, "owner", "chef")).toBe(false);
    requestNewDraft(id, "owner", "chef");
    expect(requestedDraft(id, "other", "chef")).toBe(false);
    expect(requestedDraft(id, "owner", "trainer")).toBe(false);
    expect(requestedDraft("another", "owner", "chef")).toBe(false);
    expect(consumeDraftRequest(id, "owner", "chef")).toBe(true);
    expect(consumeDraftRequest(id, "owner", "chef")).toBe(false);
    requestNewDraft(id, "owner", "chef");
    vi.advanceTimersByTime(61_000);
    expect(requestedDraft(id, "owner", "chef")).toBe(false);
    requestNewDraft(id, "owner", "chef");
    await clearStartData("owner");
    expect(requestedDraft(id, "owner", "chef")).toBe(false);
  });
  it("손상되거나 알 수 없는 임시 선택은 사용하지 않는다", () => {
    const id = crypto.randomUUID();
    values.set("modu-" + id, "{not-json");
    expect(readSession(id, "owner")).toBeNull();
    expect(readSession("../" + id, "owner")).toBeNull();
    values.set("modu-start-in-progress", '["bad"]');
    expect(readProgress("owner")).toBeNull();
  });
});
