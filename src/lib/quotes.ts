export const quoteServices = ["홈페이지 제작", "개인 도메인 연결", "기능 추가", "기타 상담"] as const;
export const quoteStages = ["new", "consulting", "quoted", "closed"] as const;
export type QuoteStage = (typeof quoteStages)[number];
export const stageNames: Record<QuoteStage, string> = {
  new: "신규 접수",
  consulting: "상담 중",
  quoted: "견적 전달",
  closed: "상담 종료",
};
export const quoteDays = 90;
export const quoteConsent = "quote-v1";
export type Quote = {
  id: string;
  name: string;
  contact: string;
  services: string[];
  report?: {
    slug: string;
    publishedAt: string;
    priority: string;
    signal?: string;
    current?: "same" | "changed" | "unavailable" | "unknown";
  };
  message: string;
  createdAt: number;
  updatedAt: number;
  stage: QuoteStage;
  note: string;
  revision: number;
};
export type QuoteCursor = { id: string; createdAt: number };
export type QuotePage = { items: Quote[]; next?: QuoteCursor };

export function phoneDigits(value: string) {
  return value.replace(/[ ()-]/g, "");
}
export function isQuoteContact(value: string) {
  if (value.includes("@"))
    return /^[a-zA-Z0-9_+.-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,63}$/.test(value);
  return /^(?:0\d{8,10}|1\d{7}|\+[1-9]\d{7,14})$/.test(phoneDigits(value));
}
