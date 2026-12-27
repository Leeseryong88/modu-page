import "server-only";
import { AppError } from "./firebase";
import { fieldStep } from "@/lib/schema";

// Match specific solicitations, not mentions of a topic. Evaluate only the
// public payload, never other drafts, uploaded files or private inquiry data.
const rules: [RegExp, string][] = [
  [
    /(?:아동|미성년자|청소년)성착취물(?:판매|팝니다|공유|다운로드|구매)|(?:불법촬영물|몰카영상)(?:판매|팝니다|유포|공유)/u,
    "불법 촬영물 또는 성착취물 유통",
  ],
  [/(?:필로폰|메스암페타민|코카인|마약류)(?:직거래|판매합니다|팝니다|구매문의|배송가능)/u, "불법 약물 거래"],
  [/(?:사설토토|불법카지노|불법도박)(?:회원모집|가입문의|추천코드|가입코드|총판모집)/u, "불법 도박 모집"],
  [
    /(?:계좌비밀번호|카드비밀번호|보안카드번호|인증번호|otp번호|카드cvc)(?:를|을)?(?:카톡|문자|이메일|전화|메시지|dm|문의함)(?:로|으로)(?:보내주세요|전송하세요|알려주세요|보내십시오)/u,
    "비밀번호 또는 인증 정보 요구",
  ],
];
function violation(text: string) {
  const normalized = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{Cf}._·-]/gu, "");
  if (/https?:\/\/[^\s/?#]+@[^\s/?#]+/i.test(text)) return "접속 정보를 포함한 링크";
  for (const [pattern, reason] of rules) if (pattern.test(normalized)) return reason;
}
export function inspectPublication(value: unknown, path = ""): { path: string; reason: string } | null {
  if (typeof value === "string") {
    const reason = violation(value);
    return reason ? { path, reason } : null;
  }
  if (!value || typeof value !== "object") return null;
  for (const [key, child] of Object.entries(value)) {
    const result = inspectPublication(child, path ? path + "." + key : key);
    if (result) return result;
  }
  return null;
}
export function screenPublication(value: unknown) {
  const hit = inspectPublication(value);
  if (!hit) return;
  const field = hit.path.split(".")[0];
  const where: Record<string, string> = {
    name: "홈페이지 이름",
    tagline: "첫 화면 문구",
    about: "소개",
    services: "서비스 안내",
    projects: "작업 소개",
    schedule: "일정",
    links: "외부 링크",
    reviews: "후기",
    blocks: "추가 섹션",
    title: "일정 제목",
    detail: "일정 상세",
  };
  const message =
    (where[field] || "공개 내용") +
    "에서 " +
    hit.reason +
    " 의심 문구를 발견했어요. 해당 부분을 수정하고 다시 공개해 주세요. 잘못 감지됐다면 고객센터에 문의해 주세요.";
  throw new AppError(400, message, [{ path: hit.path, step: fieldStep(hit.path), message }]);
}
