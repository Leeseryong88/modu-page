import type { SiteContent } from "./schema";
import type { INQUIRY_KINDS } from "./inquiry-kinds";

// Independent of the visual theme. An owner can change typography or the
// cover without changing what a visitor is asking for.
export const experienceKeys = [
  "chef",
  "diver",
  "director",
  "trainer",
  "cafe",
  "florist",
  "photographer",
  "interior",
] as const;
export type Experience = (typeof experienceKeys)[number];
type InquiryKind = (typeof INQUIRY_KINDS)[number];
type ExperienceInfo = { label: string; kind: InquiryKind; action: string; hint: string };
export const experiences: Record<Experience, ExperienceInfo> = {
  chef: {
    label: "셰프",
    kind: "예약·주문 문의",
    action: "다이닝 문의",
    hint: "원하는 날짜와 인원, 행사 장소를 알려주세요.",
  },
  diver: {
    label: "프리다이빙",
    kind: "참여·수강 문의",
    action: "강습 문의",
    hint: "원하는 날짜와 인원, 다이빙 경험을 알려주세요.",
  },
  director: {
    label: "디렉터",
    kind: "협업·채용 제안",
    action: "프로젝트 제안",
    hint: "브랜드와 필요한 작업, 희망 일정을 알려주세요.",
  },
  trainer: {
    label: "트레이너",
    kind: "상담 문의",
    action: "체험 상담",
    hint: "관심 있는 수업과 가능한 요일을 알려주세요.",
  },
  cafe: {
    label: "카페",
    kind: "예약·주문 문의",
    action: "주문 문의",
    hint: "원하는 메뉴와 수량, 방문할 시간을 알려주세요.",
  },
  florist: {
    label: "꽃집",
    kind: "예약·주문 문의",
    action: "주문 상담",
    hint: "선물할 날과 예산, 원하는 색감을 알려주세요.",
  },
  photographer: {
    label: "사진작가",
    kind: "견적 문의",
    action: "촬영 문의",
    hint: "촬영 대상과 날짜, 장소를 알려주세요.",
  },
  interior: {
    label: "인테리어",
    kind: "견적 문의",
    action: "견적 문의",
    hint: "바꾸고 싶은 공간과 대략적인 면적, 시공 지역을 알려주세요.",
  },
};
export function experienceFor(text: string): Experience | undefined {
  const value = text.trim().replace(/\s/g, "");
  if (/다이빙|freediv/i.test(value)) return "diver";
  if (/셰프|쉐프|요리사|다이닝|chef/i.test(value)) return "chef";
  if (/디렉터|브랜드디자인|아트디렉|director/i.test(value)) return "director";
  if (/사진작가|사진관|포토그래퍼|photographer/i.test(value)) return "photographer";
  if (/트레이너|필라테스|요가|퍼스널트레이닝|trainer/i.test(value)) return "trainer";
  if (/카페|커피|베이커리|cafe|coffee/i.test(value)) return "cafe";
  if (/플로리스트|플라워|꽃집|florist/i.test(value)) return "florist";
  if (/인테리어|시공|리모델링|건축|공간디자인/i.test(value)) return "interior";
}
export function experienceInfo(c: SiteContent) {
  return c.experience ? experiences[c.experience] : undefined;
}
export function projectBefore(rows: SiteContent["projects"], selected: SiteContent["projects"][number]) {
  if (!selected.beforeId || selected.beforeId === selected.id) return;
  return rows.find((item) => item.id === selected.beforeId && !!item.image && !!item.title.trim());
}
