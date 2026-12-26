import type { SiteContent } from "./schema";
import { experienceFor, type Experience } from "./experience";

export type IntroField = "tagline" | "about";

const prompts: Record<Experience, [string, string, string]> = {
  chef: [
    "한 접시에 담는 계절의 맛",
    "함께 먹는 사람을 떠올리며 메뉴를 짭니다.",
    "식탁의 분위기와 좋아하는 맛을 들려주세요.",
  ],
  florist: [
    "말로 다 담지 못한 마음을 꽃으로 전해요.",
    "선물할 사람과 그날의 분위기를 먼저 떠올려요.",
    "좋아하는 색과 전하고 싶은 마음을 알려주세요.",
  ],
  diver: [
    "한 번의 호흡으로 만나는 물속 풍경",
    "물속을 처음 만나는 순간부터 함께합니다.",
    "나에게 맞는 수업을 천천히 살펴보세요.",
  ],
  director: [
    "브랜드가 처음 눈에 들어오는 순간을 디자인합니다.",
    "한눈에 알아볼 수 있는 그 브랜드만의 표정을 찾습니다.",
    "작업마다 달라지는 색과 형태를 살펴보세요.",
  ],
  trainer: [
    "매일의 생활에 맞춰 함께 만드는 운동 습관",
    "하루를 어떻게 보내는지 듣는 것부터 시작합니다.",
    "내게 맞는 수업이 궁금하다면 운동 목표를 알려주세요.",
  ],
  cafe: [
    "커피 한 잔과 함께 쉬어 가는 곳",
    "좋아하는 커피 한 잔과 잠시 머물 시간을 준비합니다.",
    "오늘의 메뉴를 골라 보세요.",
  ],
  photographer: [
    "보고 또 보고 싶은 순간을 사진에 담습니다.",
    "자연스러운 표정과 그날의 빛을 담고 싶습니다.",
    "마음에 드는 사진과 남기고 싶은 장면을 들려주세요.",
  ],
  interior: [
    "사는 사람의 하루에서 시작하는 공간 디자인",
    "자주 오가는 길과 오래 머무는 곳을 먼저 살핍니다.",
    "어떤 공간에서 지내고 싶은지 들려주세요.",
  ],
};

export function introOptions(c: SiteContent, field: IntroField, note: string) {
  const profile = c.experience ?? experienceFor(c.specialty || c.industry);
  const subject = c.name.trim();
  const service = c.services.find((s) => s.title.trim())?.title.trim();
  const role = c.specialty?.trim() || (c.industry !== "기타" && c.industry) || service || "";
  const info = [c.region.trim(), role, subject].filter(Boolean).join(" · ");
  const details = note
    .trim()
    .split(/\n+|,\s*/u)
    .map((v) => v.trim())
    .filter(Boolean);
  const [headline, story, invite] = profile
    ? prompts[profile]
    : [
        [subject, service || role].filter(Boolean).join(" · ") || "제가 하는 일을 소개합니다.",
        "안녕하세요." + (subject ? " " + subject + "입니다." : ""),
        "궁금한 점이 있다면 편하게 이야기해 주세요.",
      ];
  const first = details[0] || headline;
  const natural = /[.!?。…]$|(?:해요|세요|합니다|입니다|어요|아요|니다)$/.test(first);
  const concise = details.join(" · ");
  const lead = details.length > 1 ? details.slice(1).join(" · ") + " — " + first : first;
  const intros =
    field === "tagline"
      ? [
          details.length ? concise : headline,
          details.length && !natural && profile
            ? [lead, story].join(". ")
            : [subject, first].filter(Boolean).join(" — "),
          details.length > 1 ? lead : profile ? headline : [info, first].filter(Boolean).join(" · "),
          info,
          invite,
        ]
      : [
          [subject ? "안녕하세요. " + subject + "입니다." : "", details.join("\n") || story]
            .filter(Boolean)
            .join("\n\n"),
          [info, details.join("\n") || headline, invite].filter(Boolean).join("\n\n"),
          [story, ...details, invite].join("\n\n"),
        ];
  return [...new Set(intros.map((s) => s.trim()))]
    .filter((t) => t && t !== c[field] && t.length <= (field === "tagline" ? 80 : 1000))
    .slice(0, 3);
}

type Model = {
  availability: (o: object) => Promise<string>;
  create: (o: object) => Promise<{
    prompt: (text: string, options: { signal: AbortSignal }) => Promise<string>;
    destroy: () => void;
  }>;
};
const ko = {
  expectedInputs: [{ type: "text", languages: ["ko"] }],
  expectedOutputs: [{ type: "text", languages: ["ko"] }],
};

// Don't initiate a model download or contact a remote provider. Only use
// an already available model that accepts Korean input AND output.
export async function localWriter() {
  const model = (globalThis as typeof globalThis & { LanguageModel?: Model }).LanguageModel;
  try {
    return model && (await model.availability(ko)) === "available" ? model : null;
  } catch {
    return null;
  }
}
export async function rewriteIntro(model: Model, field: IntroField, notes: string, signal: AbortSignal) {
  const session = await model.create({ ...ko, signal });
  try {
    const limit = field === "tagline" ? 80 : 1000;
    const prompt =
      "한국어 홈페이지의 " +
      (field === "tagline" ? "한 줄 소개를 45자 이내" : "소개글을 두세 문장") +
      "로 작성해 주세요. 메모에 있는 사실만 쓰고 연락처, 과장, 가격, 경력, 수치, 이름을 만들어 내지 마세요. 제목이나 해설, 마크다운 없이 완성된 글만 주세요. 다음은 글감입니다.\n" +
      notes;
    const text = (await session.prompt(prompt, { signal })).trim();
    if (
      !text ||
      text.length > limit ||
      !/[가-힣]/.test(text) ||
      /https?:\/\/|@|\d{2,4}[-. ]\d{3,4}[-. ]\d{4}/.test(text)
    )
      return "";
    return field === "tagline" ? text.replace(/\s+/g, " ") : text;
  } finally {
    session.destroy();
  }
}
