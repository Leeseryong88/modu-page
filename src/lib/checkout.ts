import { api } from "./api-client";
import type { TestView } from "./toss-test";
export const checkoutPath = "/dashboard/subscription/checkout";
export const checkoutApi = "/api/subscription/checkout";
export const checkout = <T = TestView>(action: string, body: object = {}, owner?: string) =>
  api<T>(checkoutApi, { method: "POST", body: JSON.stringify({ action, ...body }) }, owner);
