import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api-client";

const { auth, tokenFor, request } = vi.hoisted(() => {
  const tokenFor = vi.fn<(refresh?: boolean) => Promise<string>>().mockResolvedValue("");
  return {
    tokenFor, request: vi.fn(),
    auth: { currentUser: { getIdToken: tokenFor } as { uid?: string; getIdToken: typeof tokenFor } | null },
  };
});
vi.mock("@/lib/firebase-client", () => ({ firebaseClient: () => ({ auth }) }));
const response = (status: number) => Response.json(status === 200 ? { saved: true } : { error: "실패" }, { status });
const save = { method: "PUT", body: JSON.stringify({ revision: 4 }) };
beforeEach(() => {
  request.mockReset();
  tokenFor.mockReset().mockResolvedValue("");
  auth.currentUser = { getIdToken: tokenFor };
  vi.stubGlobal("fetch", request);
});
afterEach(() => vi.unstubAllGlobals());

describe("초안 저장 중 인증 만료", () => {
  it("다른 계정으로 로그인한 후 이전 편집기의 예약 저장은 전송하지 않는다", async () => {
    auth.currentUser = { uid: "second", getIdToken: tokenFor };
    await expect(api("/api/site", save, "first")).rejects.toMatchObject({ status: 401 });
    expect(request).not.toHaveBeenCalled();
    expect(tokenFor).not.toHaveBeenCalled();
  });
  it("처음 401이면 동일 계정에서 새 인증을 확인하고 같은 버전을 한 번만 보낸다", async () => {
    request.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(200));
    expect(await api("/api/site", save)).toEqual({ saved: true });
    expect(tokenFor).toHaveBeenLastCalledWith(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1].body).toBe(save.body);
  });
  it("두 번째 401은 사용자에게 알린다", async () => {
    request.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(401));
    await expect(api("/api/site", save)).rejects.toMatchObject({ status: 401 });
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("도중에 계정이 달라지면 이전 초안을 다시 보내지 않는다", async () => {
    request.mockImplementationOnce(() => {
      auth.currentUser = { getIdToken: tokenFor };
      return response(401);
    });
    await expect(api("/api/site", save)).rejects.toMatchObject({ status: 401 });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it.each(["/api/site/delete","/api/site/publish","/api/subscription/checkout"])("다른 작업의 재요청 금지 – %s", async (url) => {
    request.mockResolvedValueOnce(response(401));
    await expect(api(url, { method: "POST" })).rejects.toMatchObject({ status: 401 });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it.each([403,409,503])("인증 만료 이외 오류는 중복 요청하지 않는다 – %i", async (status) => {
    request.mockResolvedValueOnce(response(status));
    await expect(api("/api/site", save)).rejects.toMatchObject({ status });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("서버가 JSON 대신 장애 안내문을 보내도 상태를 보존한다", async () => {
    request.mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    await expect(api("/api/site", save)).rejects.toMatchObject({ status: 503 });
  });
});
