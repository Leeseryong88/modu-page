import { z } from "zod";
import { sectionId } from "./site-structure";
import {
  hasContent,
  isBlock,
  labelFor,
  navigationFor,
  sectionOrder,
  sectionsFor,
  type SitePart,
} from "./page-model";
import type { SiteContent, ValidationIssue } from "./schema";

const step = z.union([sectionId, z.enum(["overview", "menu", "hero", "review"])]);
export type EditorStep = z.infer<typeof step>;
const steps = z.array(step).max(32);
export const guideSchema = z
  .object({
    mode: z.enum(["guided", "free"]),
    current: step,
    done: steps,
    later: steps,
    kept: z.array(z.string().max(145)).max(1024),
  })
  .strict();

export type GuideState = z.infer<typeof guideSchema>;

export function newGuide(): GuideState {
  return { mode: "free", current: "hero", done: [], later: [], kept: [] };
}

// Use the chosen template, never the heading the owner is currently typing.
export function careerFields(industry?: string) {
  switch (industry) {
    case "요가":
    case "음악 레슨":
    case "법률사무소":
    case "세무사무소":
    case "영어학원":
    case "수학학원":
    case "헬스장":
    case "필라테스":
    case "강사·트레이너":
      return {
        item: "구성원",
        title: "이름",
        period: "담당 분야",
        hint: "예를 들어 기초 수업",
        detail: "소개",
      };
    case "한의원":
    case "건설회사":
    case "제조업체":
      return {
        item: "단계",
        title: "단계 이름",
        period: "시점",
        hint: "예를 들어 첫 상담",
        detail: "진행 내용",
      };
    case "개발자":
    case "포트폴리오":
      return {
        item: "작업",
        title: "작업 이름",
        period: "분야",
        hint: "예를 들어 서비스 개발",
        detail: "맡은 일",
      };
    default:
      return {
        item: "경력",
        title: "경력 · 활동",
        period: "기간",
        hint: "2024 — 현재",
        detail: "담당 업무 · 성과",
      };
  }
}

// The draft permits empty inputs. These are needed for publication only
// if the owner chooses to keep the corresponding row.
export function requiredForPublication(path: string) {
  return (
    /^(name|industry|tagline)$/.test(path) ||
    /^(services|projects|career)\.\d+\.title$/.test(path) ||
    /^(projects\.\d+\.image|reviews\.\d+\.(quote|author)|faq\.\d+\.(question|answer)|highlights\.\d+\.(value|label)|(links|actions)\.\d+\.(label|url))$/.test(
      path,
    )
  );
}

// Include empty sections that were added explicitly. Do not turn the unused
// optional sections in an older draft into a set of compulsory chores.
export function editorSteps(c: SiteContent): EditorStep[] {
  const nav = navigationFor(c);
  const parts = sectionOrder(c).filter(
    (id) =>
      !nav.hidden.includes(id) &&
      (id === "contact" || isBlock(id) || hasContent(c, id) || nav.included?.includes(id)),
  );
  return ["overview", "menu", "hero", ...parts, "review"];
}

// Clearing the last line to retype it is not a request to remove a section.
// Keep the blank field, menu and step mounted, even across a save and reload.
export function retainEmptySections(before: SiteContent, next: SiteContent) {
  const nav = navigationFor(next);
  const cleared = sectionOrder(next).filter(
    (id) =>
      id !== "contact" &&
      !isBlock(id) &&
      !nav.hidden.includes(id) &&
      !nav.included?.includes(id) &&
      hasContent(before, id) &&
      !hasContent(next, id),
  );
  const kept = nav.included?.filter((id) => hasContent(before, id) || !hasContent(next, id)) ?? [];
  if (!cleared.length && kept.length === (nav.included?.length ?? 0)) return next;
  const navigation = { ...nav };
  if (kept.length || cleared.length) navigation.included = [...kept, ...cleared];
  else delete navigation.included;
  return { ...next, navigation };
}

// Empty but deliberately inserted sections are editable. Do not silently
// drop an owner's button from the visitor's page when a target is emptied.
export function missingDestinations(c: SiteContent): ValidationIssue[] {
  const visible = sectionsFor(c, false);
  return (c.actions ?? []).flatMap(({ target, label }, index) =>
    target === "external" || visible.includes(target) || c.navigation?.hidden.includes(target)
      ? []
      : [
          {
            path: "actions." + index + ".target",
            message:
              "‘" +
              (label || index + 1 + "번째") +
              "’ 버튼이 연결될 곳에 내용이 없어요. 연결을 바꾸거나 내용을 채워주세요.",
            step: 1,
          },
        ],
  );
}

export function stepTitle(c: SiteContent, step: EditorStep) {
  switch (step) {
    case "overview":
      return "전체 구성";
    case "menu":
      return "이름과 메뉴";
    case "hero":
      return "대표 화면";
    case "review":
      return "최종 확인";
    default:
      return labelFor(c, step);
  }
}

export function stepPart(step: EditorStep): SitePart {
  return step === "menu" || step === "overview" || step === "review" ? "hero" : step;
}

// Identify steps by immutable section ID, not a position that can change.
export function guideFor(c: SiteContent, guide: GuideState): GuideState {
  const order = editorSteps(c);
  const done = [...new Set(guide.done)].filter((id) => order.includes(id));
  return {
    ...guide,
    current: order.includes(guide.current) ? guide.current : "menu",
    done,
    later: [...new Set(guide.later)].filter((id) => order.includes(id) && !done.includes(id)),
  };
}

export function visitStep(guide: GuideState, next: EditorStep, mark?: "done" | "later"): GuideState {
  if (!mark) return { ...guide, current: next };
  const other = (id: EditorStep) => id !== guide.current;
  const done = guide.done.filter(other);
  const later = guide.later.filter(other);
  (mark === "done" ? done : later).push(guide.current);
  return { ...guide, current: next, done, later };
}
