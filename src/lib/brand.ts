import { isServiceOrigin, publishedUrl, rootDomain, serviceOrigin } from "./domains";

export const BRAND = {
  name: "이즈마이페이지",
  logoText: "IsMyPage",
  mark: "/brand/mark.svg?v=ismypage1",
  tagline: "코딩 없이 만드는 나만의 홈페이지",
  description: "코딩 없이 만드는 나만의 홈페이지. 원하는 디자인을 고르고 사진과 글만 바꿔 보세요. 완성된 홈페이지를 링크 하나로 공유할 수 있어요.",
  templateName: "퍼스널 브랜딩",
};
const configuredOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
// Canonicalize the original project URL as well, so old deployments' links
// and the www dashboard create identical public addresses.
export const SITE_ORIGIN = isServiceOrigin(configuredOrigin) ? serviceOrigin : configuredOrigin;
export const siteSuffix = SITE_ORIGIN === serviceOrigin ? "." + rootDomain : "";
export const publicSiteUrl = (slug: string) => publishedUrl(SITE_ORIGIN, slug);

export const COLORS = {
  navy: { name: "딥 네이비", value: "#233c52", soft: "#eef2f5" },
  green: { name: "포레스트 그린", value: "#285343", soft: "#eff4f1" },
  brown: { name: "웜 브라운", value: "#72503b", soft: "#f6f1ed" },
  terracotta: { name: "테라코타", value: "#a04732", soft: "#fbf0ec" },
  charcoal: { name: "차콜", value: "#333b3e", soft: "#f1f3f3" },
} as const;
