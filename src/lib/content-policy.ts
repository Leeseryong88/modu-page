export const CONTENT_POLICY = "publish-2026-12-27-v1";
export const reportConsent = "report-v1";
export const reportTypes = [
  "사칭·사기",
  "개인정보·명예 침해",
  "저작권·상표권 침해",
  "불법 촬영물·성착취",
  "불법 판매·도박",
  "기타 유해 콘텐츠",
] as const;
export const reviewStages = {
  new: "신규 신고",
  consulting: "검토 중",
  quoted: "조치 및 통지",
  closed: "처리 종료",
} as const;
