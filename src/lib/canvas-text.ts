import type { HeadingKey, SiteContent } from "./schema";
import { sectionView, type SitePart } from "./page-model";
import { updateSection } from "./section-edit";

export type CanvasField = { part: SitePart; path: string; label: string; limit: number; multiline: boolean };
type Rule = readonly [string, number, boolean?];
const basic = {
  name: ["이름", 30],
  heroTitle: ["대표 제목", 60],
  subtitle: ["부제목", 100, true],
  businessInfo: ["사업자 정보", 400, true],
  specialty: ["직업·업종", 60],
  tagline: ["한 줄 소개", 80, true],
  about: ["소개글", 1000, true],
  region: ["지역", 50],
  hours: ["운영 시간", 100],
  address: ["주소", 200],
} as const;
const lists = {
  services: { title: ["서비스 이름", 30], meta: ["가격·정보", 80], description: ["서비스 설명", 400, true] },
  projects: { title: ["사진 제목", 50], meta: ["사진 정보", 80], description: ["사진 설명", 400, true] },
  career: { title: ["활동 이름", 100], period: ["기간", 30], detail: ["활동 내용", 300, true] },
  reviews: { author: ["작성자", 45], role: ["작성자 소개", 60], quote: ["후기", 450, true] },
  highlights: { label: ["항목 이름", 36], value: ["핵심 정보", 20] },
  faq: { question: ["질문", 100], answer: ["답변", 800, true] },
} as const;
type List = keyof typeof lists;
function rule(path: string): Rule | undefined {
  if (Object.hasOwn(basic, path)) return basic[path as keyof typeof basic];
  if (/^headings\.(about|services|projects|contact)Kicker$/.test(path)) return ["작은 제목", 30];
  if (/^headings\.(about|services|career|projects|reviews|faq|schedule|contact)Title$/.test(path))
    return ["영역 제목", path === "headings.contactTitle" ? 80 : 60];
  if (/^headings\.(services|career|projects|reviews|faq|schedule|contact)Intro$/.test(path))
    return ["영역 설명", path === "headings.contactIntro" ? 200 : 300, true];
  if(path==="headings.contactActionTitle")return ["연락 버튼 제목",40];
  if(path==="headings.contactActionText")return ["연락 버튼 설명",100];
  if(path==="headings.inquiryKicker")return ["양식 작은 제목",30];
  if(path==="headings.inquiryTitle")return ["양식 제목",80];
  if(path==="headings.inquiryIntro")return ["양식 안내",200,true];
  const row = /^(\w+)\.(\d+)\.(\w+)$/.exec(path);
  if (!row || !Object.hasOwn(lists, row[1])) return;
  const fields: Record<string, Rule> = lists[row[1] as List];
  if (Object.hasOwn(fields, row[3])) return fields[row[3]];
}

export function canvasField(part: SitePart, path: string): CanvasField | undefined {
  const spec = rule(path);
  if (spec) return { part, path, label: spec[0], limit: spec[1], multiline: !!spec[2] };
}

export function readCanvasText(content: SiteContent, { part, path }: CanvasField): string | undefined {
  if (!rule(path)) return;
  const view = sectionView(content, part);
  const [key, index, field] = path.split(".");
  if (key === "headings") return view.headings?.[index as HeadingKey];
  if (!field) return view[path as keyof typeof basic];
  const row = view[key as List]?.[Number(index)];
  if (row && field in row) return row[field as keyof typeof row];
}

// Only the scalar fields above can be edited on the page. URLs, IDs, images and
// complex settings continue to use their validated, specialized controls.
export function writeCanvasText(content: SiteContent, input: CanvasField, value: string | undefined) {
  const { path, part } = input;
  const spec = rule(path);
  if (!spec || (value !== undefined && value.length > spec[1]) || readCanvasText(content, input) === value)
    return content;
  const [key, index, field] = path.split(".");
  const target = key === "name" || key === "region" ? "hero" : part;
  return updateSection(content, target, (view) => {
    if (key === "headings") {
      const headings = { ...view.headings };
      if (value === undefined) delete headings[index as HeadingKey];
      else headings[index as HeadingKey] = value;
      return { ...view, headings };
    }
    if (path === "heroTitle" && value === undefined) {
      const restored = { ...view };
      delete restored.heroTitle;
      return restored;
    }
    if (!field) return { ...view, [key]: value ?? "" };
    const rows = view[key as List];
    if (!rows?.[Number(index)]) return view;
    return { ...view, [key]: rows.map((row, i) => i === Number(index) ? { ...row, [field]: value } : row) };
  });
}
