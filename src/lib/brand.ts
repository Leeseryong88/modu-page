export const BRAND = {
  name: "모두의페이지",
  logoText: "modu.page",
  description: "전문가를 위한 퍼스널 브랜딩 사이트. 디자인을 고르고 내 이름과 경력, 포트폴리오를 담아 하나의 주소로 공유하세요.",
  templateName: "상·중·하단 조립형",
};
export const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
export const COLORS = {
  navy: { name: "딥 네이비", value: "#233c52", soft: "#eef2f5" },
  green: { name: "포레스트 그린", value: "#285343", soft: "#eff4f1" },
  brown: { name: "웜 브라운", value: "#72503b", soft: "#f6f1ed" },
  terracotta: { name: "테라코타", value: "#a04732", soft: "#fbf0ec" },
  charcoal: { name: "차콜", value: "#333b3e", soft: "#f1f3f3" },
} as const;
