import { firebaseClient } from "./firebase-client";
import type { ValidationIssue } from "./schema";
export class ApiError extends Error {
  constructor(message: string, public status: number, public issues?: ValidationIssue[]) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit, expectedOwner?: string): Promise<T> {
  const auth = firebaseClient().auth;
  const user = auth.currentUser;
  const expired = () => new ApiError("로그인이 만료됐어요. 작성한 내용을 보관하고 다시 로그인해 주세요.", 401);
  // A scheduled edit may fire after a different account signed in. Don't
  // start such a request, even when both drafts happen to have the same revision.
  if (!user || (expectedOwner !== undefined && user.uid !== expectedOwner)) throw expired();

  async function send(refresh: boolean) {
    if (!user || auth.currentUser !== user) throw expired();
    const token = refresh ? await user.getIdToken(true).catch(() => { throw expired(); }) : await user.getIdToken();
    if (auth.currentUser !== user) throw expired();
    const headers = new Headers(init?.headers);
    if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    headers.set("Authorization", "Bearer " + token);
    return fetch(url, { ...init, cache: "no-store", headers });
  }

  let res = await send(false);
  const method = init?.method?.toUpperCase() ?? "GET";
  // Replay a revision-checked draft only after an authentication rejection.
  // Never replay a publish, checkout, delete or a request of unknown outcome.
  const draftRequest = (url === "/api/site" && (method === "GET" || method === "PUT")) ||
    (url === "/api/site/start" && method === "POST");
  const reusable = init?.body == null || typeof init.body === "string";
  if (res.status === 401 && draftRequest && reusable && !init?.signal?.aborted) res = await send(true);
  if (res.status === 401 && draftRequest) throw expired();

  const data = await res.json().catch(() => {
    if (res.ok) throw new ApiError("서버 응답을 확인하지 못했어요. 새로고침 후 저장 상태를 확인해 주세요.", 502);
    return null;
  });
  if (!res.ok) {
    const message = typeof data?.error === "string" && data.error ? data.error
      : res.status >= 500 ? "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요." : "요청을 처리하지 못했어요.";
    throw new ApiError(message, res.status, data?.issues);
  }
  return data as T;
}
