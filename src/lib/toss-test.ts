declare global {
  interface Window {
    TossPayments?: (key: string) => {
      payment(options: { customerKey: string }): {
        requestBillingAuth(options: {
          method: "CARD";
          successUrl: string;
          failUrl: string;
          windowTarget?: "iframe" | "self";
        }): Promise<void>;
      };
    };
  }
}

export type TestStage =
  | "empty"
  | "registering"
  | "ready"
  | "scheduled"
  | "charging"
  | "unknown"
  | "paid"
  | "refunding"
  | "refunded"
  | "failed"
  | "removing";
export type TestView = {
  stage: TestStage;
  version: number;
  registered: boolean;
  orderId: string | null;
  orderAmount?: number;
  updated: number | null;
  due: number | null;
  cronAt: number | null;
  error: string | null;
};
export type Registration = { clientKey: string; customerKey: string };
export const testActions = ["charge", "schedule", "stop", "refund", "check", "remove"] as const;
export type TestAction = (typeof testActions)[number];
