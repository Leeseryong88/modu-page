import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeDraftRequest, requestNewDraft, requestedDraft, clearProgress, clearStartData, readProgress, readSession, rememberSession, saveProgress } from "@/lib/start-photo";

import { clearExampleStart, matchesExampleStart, rememberExampleStart } from "@/lib/example-start";
import { authReturnPath, startEditorHref, startModeFromPath } from "@/lib/start-path";

describe("로그인 후 선택한 작성 방식 열기", () => {
  it.each(["quick","example"] as const)("작성 방식 %s와 선택 예시만 보존한다", mode => {
    const next = startEditorHref("workshop", mode);
    expect(authReturnPath(next)).toBe(next);
    expect(startModeFromPath(next)).toBe(mode);
    expect(new URL(next, "https://local.invalid").pathname).toBe("/dashboard/editor");
    expect(next).not.toContain("setup=");
  });
  it.each([
    "/dashboard/editor?example=cafe&guided=1&start=industry",
    "/login?example=cafe&start=quick", "/dashboard/editor?start=quick",
    "/dashboard/editor?example=cafe&start=bad", "/dashboard/editor?example=cafe&start=quick&start=industry",
    "/dashboard/editor?example=cafe&example=lawyer&start=quick", "/dashboard/editor?example=cafe&start=example&setup=old",
    "/dashboard/editor?example=https%3A%2F%2Felsewhere.test&start=industry", "/dashboard/editor?example=cafe#start=quick",
  ])("모호하거나 완료된 주소에서는 새 입력창을 강제로 열지 않는다 %s", path => {
    expect(startModeFromPath(path)).toBeUndefined();
  });
});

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
  it("홈에서 고른 예시만 로그인 후 한 번 열고 주소만으로는 열지 않는다", () => {
    expect(matchesExampleStart("diver", "owner")).toBe(false);
    rememberExampleStart("diver", null);
    expect(matchesExampleStart("diver", "")).toBe(false);
    expect(matchesExampleStart("chef", "owner")).toBe(false);
    expect(matchesExampleStart("diver", "owner")).toBe(true);
    clearExampleStart();
    expect(matchesExampleStart("diver", "owner")).toBe(false);
  });
  it("다른 계정으로 바뀌거나 선택 후 30분이 지나면 예시를 자동으로 열지 않는다", () => {
    rememberExampleStart("diver", "owner");
    expect(matchesExampleStart("diver", "other")).toBe(false);
    expect(matchesExampleStart("diver", "owner")).toBe(true);
    vi.setSystemTime(2.5 * hour);
    expect(matchesExampleStart("diver", "owner")).toBe(false);
  });
  it("예시를 다시 고르면 이전 선택을 취소하고 브라우저 저장소가 막혀도 현재 탭에서 전달한다", () => {
    vi.stubGlobal("sessionStorage", undefined);
    rememberExampleStart("diver", null);
    rememberExampleStart("chef", "owner");
    expect(matchesExampleStart("diver", "owner")).toBe(false);
    expect(matchesExampleStart("chef", "owner")).toBe(true);
    clearExampleStart();
    expect(matchesExampleStart("chef", "owner")).toBe(false);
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
  it("인증 전에는 빠른 작성, 업종 안내와 편집기 전달 내용을 보관할 수 없다", async () => {
    const guide = { source: "cafe", design: "trainer", step: "review", mode: "industry" } as const;
    await expect(saveProgress("", identity, 0, [])).rejects.toThrow("로그인");
    await expect(saveProgress("", identity, null, [], undefined, guide)).rejects.toThrow("로그인");
    await expect(rememberSession(identity, [], "", guide)).rejects.toThrow("로그인");
    expect(values.size).toBe(0);
  });
  it("이전 버전에서 이미 로그인 페이지까지 이동한 탭은 로그인한 뒤에만 한 번 인계된다", async () => {
    const id = crypto.randomUUID();
    const guide = { source: "cafe", design: "trainer", step: "review", mode: "industry" } as const;
    const answer = { ...identity, preferences: { template: "헬스장" as const } };
    const legacy = { id, identity: answer, owner: null, expires: 3 * hour, photoCount: 0, guide };
    values.set("modu-" + id, JSON.stringify(legacy));
    values.set("modu-guide-in-progress", JSON.stringify(legacy));
    expect(readSession(id, "owner")).toBeNull();
    values.set("modu-starting", id);
    expect(readSession(id, null)).toBeNull();
    expect(readProgress(null, "guide")).toBeNull();
    expect(readProgress("owner", "guide")).toBeNull();
    expect(readSession(id, "owner")).toMatchObject({ guide, id, identity: answer });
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
