import { businessCopy } from "./business-copy";
import { navigationFor, type PageSection } from "./page-model";
import type { SiteContent } from "./schema";

type Recipe = {
  title: string;
  pattern: RegExp;
  industry: SiteContent["industry"];
  design: SiteContent["layout"]["top"];
  order: PageSection[];
  examples: string;
  names?: Partial<Record<PageSection, string>>;
};

// Recommendations only change a newly personalised draft. Never reinterpret a saved site.
export const recipes: Recipe[] = [
  {
    title: "카페",
    pattern: /카페|커피|베이커리|디저트|coffee|cafe/i,
    industry: "카페",
    design: "press",
    order: ["projects", "services", "about", "contact"],
    examples: "매장 사진 · 메뉴 · 소개 · 방문 안내",
    names: { projects: "매장 사진", contact: "방문 안내" },
  },
  {
    title: "음식점",
    pattern: /음식점|식당|레스토랑|맛집|다이닝|주점|분식|피자|치킨|restaurant/i,
    industry: "음식점",
    design: "press",
    order: ["services", "projects", "about", "contact"],
    examples: "대표 메뉴 · 음식 사진 · 매장 소개 · 방문 안내",
    names: { contact: "방문 안내" },
  },
  {
    title: "꽃집",
    pattern: /꽃집|플로리스트|플라워|florist/i,
    industry: "꽃집",
    design: "bloom",
    order: ["projects", "about", "services", "contact"],
    examples: "꽃과 공간 · 소개 · 상품 · 주문 문의",
    names: { contact: "주문 문의" },
  },
  {
    title: "미용·네일",
    pattern: /헤어|미용|네일|뷰티|살롱|왁싱|속눈썹|hair|nail/i,
    industry: "미용·네일",
    design: "bloom",
    order: ["projects", "services", "reviews", "about", "contact"],
    examples: "스타일 사진 · 시술과 가격 · 후기 · 예약 문의",
    names: { contact: "예약 문의" },
  },
  {
    title: "펜션·숙박",
    pattern: /숙박|숙소|펜션|호텔|민박|스테이|게스트하우스|캠핑/,
    industry: "펜션·숙박",
    design: "cinema",
    order: ["projects", "services", "about", "faq", "contact"],
    examples: "숙소 사진 · 객실과 요금 · 이용 안내 · 숙박 문의",
    names: { contact: "숙박 문의", faq: "이용 안내" },
  },
  {
    title: "강사·트레이너",
    pattern: /강사|트레이너|교사|클래스|교육|수업|요가|필라테스|코치|학원|트레이닝|trainer/i,
    industry: "클래스·교육",
    design: "motion",
    order: ["about", "career", "services", "schedule", "projects", "reviews", "contact"],
    examples: "강사 소개 · 경력 · 수업 · 일정 · 상담",
    names: { about: "강사 소개", services: "수업 안내", schedule: "수업 일정", contact: "상담" },
  },
  {
    title: "사진작가",
    pattern: /사진작가|사진관|촬영|포토그래퍼|photographer/i,
    industry: "사진작가",
    design: "archive",
    order: ["projects", "services", "about", "contact"],
    examples: "사진 작업 · 촬영 상품 · 작가 소개 · 촬영 문의",
    names: { contact: "촬영 문의" },
  },
  {
    title: "인테리어",
    pattern: /인테리어|시공|리모델링|건축|조경|공간디자인/,
    industry: "인테리어",
    design: "noir",
    order: ["projects", "services", "about", "reviews", "contact"],
    examples: "시공 사례 · 서비스 · 소개 · 견적 문의",
    names: { contact: "견적 문의" },
  },
  {
    title: "기업",
    pattern: /기업|회사|법인|제조|유통|스타트업|에이전시/,
    industry: "기업",
    design: "archive",
    order: ["about", "services", "projects", "contact"],
    examples: "회사 소개 · 사업 분야 · 주요 실적 · 문의",
    names: { about: "회사 소개" },
  },
  {
    title: "공방",
    // An artist or a generic studio is not necessarily a shop offering orders and lessons.
    pattern: /공방|(?:공예|도자기|도예|핸드메이드)(?:작업실|전문점|가게|숍|샵|판매|$)/,
    industry: "공방",
    design: "studio",
    order: ["projects", "about", "services", "schedule", "contact"],
    examples: "작품 · 소개 · 수업 · 주문 문의",
    names: { projects: "작품", services: "수업과 주문", contact: "주문 문의" },
  },
  {
    title: "수상 스포츠",
    pattern: /다이빙|서핑|수영|스쿠버/,
    industry: "클래스·교육",
    design: "ocean",
    order: ["schedule", "services", "projects", "about", "contact"],
    examples: "일정 · 강습 안내 · 활동 사진 · 문의",
    names: { services: "강습 안내", projects: "활동 사진" },
  },
];
export function matchRecipe(text: string) {
  const compact = text.trim().replace(/\s+/g, "");
  const exact = recipes.find((r) => r.title.replace(/\s+/g, "") === compact);
  const water = recipes.find((r) => r.design === "ocean" && r.pattern.test(compact));
  return exact ?? water ?? recipes.find((r) => r.pattern.test(compact));
}
export function setRecommendedOrder(c: SiteContent, specialty: string) {
  const recipe = matchRecipe(specialty);
  if (!recipe) return c;
  const copy = businessCopy(c.industry);
  const nav = navigationFor(c);
  c.navigation = {
    ...nav,
    order: [...recipe.order, ...nav.order.filter((key) => !recipe.order.includes(key as PageSection))],
    hidden: [],
    names: {
      services: copy.services,
      projects: copy.projects,
      ...recipe.names,
    },
  };
  c.headings = {
    ...c.headings,
    projectsTitle: recipe.names?.projects ?? copy.projects,
    servicesTitle: recipe.names?.services ?? copy.servicesTitle,
    aboutTitle: recipe.names?.about ?? copy.about,
    contactTitle: copy.contactTitle,
    contactIntro: copy.contactIntro,
  };
  return c;
}
