export const supportCategories = ["홈페이지 제작", "구독·결제", "계정", "기타"] as const;
export const supportFilters = { pending: "답변 대기", answered: "답변 완료", all: "전체" } as const;
export const supportSubjectLimit = 80;
export const supportBodyLimit = 3000;
export const supportPageSize = 12;

export type SupportFilter = keyof typeof supportFilters;
export type SupportQuestion = {
  category: (typeof supportCategories)[number];
  subject: string;
  question: string;
};

export type SupportTicket = SupportQuestion & {
  id: string;
  createdAt: number;
  sender?: string;
  answer?: string;
  answeredAt?: number;
  unread?: boolean;
};
export type SupportCursor = { at: number; id: string };
export type SupportPage = { tickets: SupportTicket[]; next?: SupportCursor };
