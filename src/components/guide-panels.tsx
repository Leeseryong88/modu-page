"use client";
import { useMemo, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Trash2,
  Clock3,
  Eye,
  Image as Picture,
  Layers,
  MousePointer2,
  PencilLine,
  Plus,
  X,
} from "lucide-react";
import { careerFields, type EditorStep, type GuideState, stepTitle, editorSteps } from "@/lib/editor-guide";
import {
  kindFor,
  labelFor,
  navigationFor,
  pageFor,
  sectionsFor,
  type SectionId,
  type SitePart,
} from "@/lib/page-model";
import {
  imageIds,
  type SiteContent,
  type SiteImage,
  type SiteRecord,
  type ValidationIssue,
} from "@/lib/schema";
import { plans } from "@/lib/industry-guides";
import { isIndustryTitle, recipes } from "@/lib/site-recipes";
import {
  fieldState,
  remainingExamples,
  pendingExamples,
  reviewKind,
  sampleKey,
  type ReviewKind,
  type SampleItem,
} from "@/lib/sample-review";
import { mediaUrl } from "@/lib/media";
import { RemovalSummary } from "./section-removal";

export type BadgeFor = (part: SitePart, path: string, value?: string | SiteImage | null) => ReactNode;

const states = { example: "예시", kept: "유지", removed: "지움", edited: "수정함", later: "나중에" };

export function useFieldBadges(
  origin: SiteRecord["exampleOrigin"],
  samples: SampleItem[],
  guide?: GuideState,
): BadgeFor {
  const originals = useMemo(() => {
    if (!origin?.baseline) return [];
    const baseline = origin.baseline;
    return remainingExamples(baseline, { exampleOrigin: { ...origin, images: imageIds(baseline) } });
  }, [origin]);
  const fields = useMemo(
    () => new Map([...originals, ...samples].map((item) => [item.part + "/" + item.path, item])),
    [originals, samples],
  );
  return function fieldBadge(part, path, value) {
    if (guide?.mode !== "guided") return null;
    const item = fields.get(part + "/" + path);
    if (!item) return null;
    const state = fieldState(item, value, guide);
    const replace = reviewKind(item) === "replace" && (state === "example" || state === "later");
    return (
      <small className="gs-badge" data-state={replace ? "replace" : state}>
        {replace ? "예시 · 교체 필요" : states[state]}
      </small>
    );
  };
}

type GuideProps = {
  content: SiteContent;
  state: GuideState;
  go: (step: EditorStep, mark?: "done" | "later") => void;
  disabled: boolean;
};

export function GuideIntro({ content: c }: { content: SiteContent }) {
  return (
    <div className="gs-welcome">
      <div className="gs-icon">
        <Layers size={24} />
      </div>
      <h2>
        선택하신 홈페이지를 <br />
        준비했어요.
      </h2>
      <p>이제 위에서부터 하나씩 내 홈페이지로 바꿔볼까요?</p>
      <div className="gs-intro-summary">
        <strong>{c.name || "내 홈페이지"}</strong>
        {navigationFor(c).mode === "tabs" ? "여러 페이지" : "한 페이지"} · {sectionsFor(c, false).length + 1}
        개 영역
      </div>
      <ul>
        <li>
          <MousePointer2 size={17} />
          원하는 곳을 눌러 바로 이동할 수 있어요.
        </li>
        <li>
          <Picture size={17} />
          사진이 없으면 나중에 바꿔도 돼요.
        </li>
        <li>
          <Check size={17} />
          변경 내용은 비공개로 자동 저장돼요.
        </li>
      </ul>
    </div>
  );
}

export function StepHeading({
  content: c,
  state,
  industry,
  back,
  open,
  toggle,
}: {
  content: SiteContent;
  state: GuideState;
  industry?: string;
  back?: () => void;
  open: boolean;
  toggle: () => void;
}) {
  const id = state.current;
  const order = editorSteps(c);
  const page =
    id === "menu" || id === "hero" || id === "overview" || id === "review" ? undefined : pageFor(c, id);
  const pageLabel = page && page !== id ? labelFor(c, page) + " 페이지 · " : "";
  return (
    <div className="gs-head">
      {back ? (
        <button type="button" onClick={back}>
          <ArrowLeft size={17} />
          {stepTitle(c, id)} 편집으로 돌아가기
        </button>
      ) : (
        <>
          <div>
            <span>
              {pageLabel}
              {id === "overview" ? "시작하기" : order.indexOf(id) + " / " + (order.length - 1) + " 단계"}
              {industry && " · " + industry}
            </span>
            <h2>{stepTitle(c, id)}</h2>
          </div>
          <button
            aria-expanded={open}
            type="button"
            onClick={toggle}
            aria-label={open ? "도구 접기" : "도구 펼치기"}
          >
            <ChevronDown size={20} />
          </button>
        </>
      )}
    </div>
  );
}

export function stepTip(c: SiteContent, id: EditorStep, industry?: string) {
  if (id === "overview" || id === "review") return "";
  if (id === "menu") return "이름과 메뉴를 먼저 바꿔보세요. 메뉴를 누르면 연결된 곳을 확인할 수 있어요.";
  const plan = industry && isIndustryTitle(industry) ? plans[industry] : undefined;
  const recipe = recipes.find((r) => r.title === industry);
  switch (kindFor(c, id)) {
    case "hero":
      return "대표 사진이나 제목을 눌러 바꿔보세요. 버튼을 누르면 연결할 곳을 정할 수 있어요.";
    case "projects":
      return plan?.photo || "바꾸고 싶은 사진을 누르세요. 사진마다 설명과 보이는 위치를 정할 수 있어요.";
    case "services":
      return plan?.question || "목록에서 한 항목씩 이름과 설명, 가격을 바꿔보세요.";
    case "career":
      switch (careerFields(id === "career" ? industry : undefined).item) {
        case "구성원":
          return "함께하는 분의 이름과 담당 분야를 적어주세요. 소개할 분을 더 추가할 수 있어요.";
        case "단계":
          return "처음부터 끝까지 어떤 순서로 진행되는지 한 단계씩 적어주세요.";
        case "작업":
          return "참여한 작업과 직접 맡은 일을 적어주세요.";
        default:
          return "소개하고 싶은 경력과 활동을 시간 순서대로 적어주세요.";
      }
    case "schedule":
      return "일정을 눌러 날짜와 시간, 장소를 바꿔보세요. 신청 링크도 넣을 수 있어요.";
    case "contact":
      return recipe?.ask || "연락받을 방법과 운영 정보를 적어주세요. 예시 연락처는 꼭 지워주세요.";
    case "reviews":
      return "실제 후기로 바꾸거나 이 영역을 삭제해 주세요.";
    case "faq":
      return "자주 받는 질문과 답변을 하나씩 열어 수정하세요.";
    case "about":
      return plan?.intro || "누구에게 어떤 일을 하는지 소개해 보세요.";
  }
}

export function GuideFooter({
  content: c,
  state,
  go,
  disabled,
  save,
  publishLabel,
  openSettings,
  saving,
  blocked,
  back,
  extra,
}: GuideProps & {
  save: () => void;
  publishLabel: string;
  openSettings?: () => void;
  saving: boolean;
  blocked: boolean;
  back?: () => void;
  extra?: ReactNode;
}) {
  const order = editorSteps(c);
  const current = state.current;
  const i = order.indexOf(current);
  const next = order[i + 1];
  return (
    <div className="gs-bottom" data-final={(current === "review" && !back) || undefined}>
      {extra}
      {back ? (
        <button className="gs-next" disabled={disabled} onClick={back}>
          편집으로 돌아가기
        </button>
      ) : (
        <>
          {i > 0 && (
            <button
              type="button"
              disabled={disabled}
              className="gs-prev"
              aria-label="이전 단계"
              onClick={() => go(order[i - 1])}
            >
              <ArrowLeft size={17} />
              이전
            </button>
          )}
          {current === "review" ? (
            <>
              {/* Reviewing a pending deletion does not write to the server.
                  Keep that click available even while autosave is in flight. */}
              <button
                type="button"
                disabled={disabled || (saving && !c.navigation?.pendingRemoval?.length)}
                onClick={save}
              >
                비공개 저장
              </button>
              {openSettings ? (
                <button
                  key="settings"
                  type="button"
                  className="gs-next"
                  onClick={openSettings}
                  disabled={disabled}
                >
                  공개 설정 열기
                </button>
              ) : (
                <button
                  key="publish"
                  type="submit"
                  form="publish-site"
                  className="gs-next"
                  disabled={disabled || saving || blocked}
                >
                  {saving ? "저장 중…" : publishLabel}
                </button>
              )}
            </>
          ) : (
            <>
              {i > 0 && (
                <button
                  type="button"
                  className="gs-skip"
                  disabled={disabled}
                  onClick={() => go(next, "later")}
                >
                  건너뛰기
                </button>
              )}
              <button type="button" className="gs-next" disabled={disabled} onClick={() => go(next, "done")}>
                {i === 0 ? "이름과 메뉴부터 시작하기" : <span>다음 · {stepTitle(c, next)}</span>}
                <ArrowRight size={17} />
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}

const categories: [ReviewKind, string][] = [
  ["replace", "바꾸거나 지워주세요"],
  ["facts", "상호·가격·이력 등"],
  ["photos", "사진과 로고"],
  ["copy", "제목과 소개 문구"],
];

export function GuideReview({
  content,
  state,
  go,
  disabled,
  owner,
  samples,
  edit,
  preview,
  clearContact,
  remove,
  restore,
  versions,
  required,
  focusField,
}: GuideProps & {
  required: ValidationIssue[];
  focusField: (path: string) => void;
  owner: string;
  samples: SampleItem[];
  edit: (part: SitePart, path?: string) => void;
  preview: () => void;
  clearContact: () => void;
  remove: (part: SitePart) => void;
  restore: (part: SectionId) => void;
  versions: () => void;
}) {
  const pending = pendingExamples(samples, state.kept);
  return (
    <div className="gs-review">
      <button className="gs-review-preview" onClick={preview}>
        <Eye size={17} />
        방문자 화면으로 확인
      </button>
      <RemovalSummary content={content} disabled={disabled} restore={restore} />
      {!!required.length && (
        <details open className="gs-required">
          <summary>
            공개 전에 고칠 곳<span>{required.length}</span>
          </summary>
          {required.map(({ message, path }, i) => (
            <button type="button" key={path + i} onClick={() => focusField(path)}>
              {message}
              <ChevronRight size={16} />
            </button>
          ))}
        </details>
      )}
      {state.later.length > 0 && (
        <details>
          <summary>나중에 하기로 한 곳 · {state.later.length}개</summary>
          {state.later.map((id) => (
            <button key={id} onClick={() => go(id)}>
              {stepTitle(content, id)} <ChevronRight size={14} />
            </button>
          ))}
        </details>
      )}
      {!!samples.length && (
        <div className="gs-summary">
          <h3>
            {!pending.length && <Check size={16} />}남아 있는 예시 {samples.length}개
          </h3>
          <p>목록을 펼치면 원문을 보고 수정할 수 있어요. 정확한 내용과 사용 가능한 사진만 남겨 주세요.</p>
        </div>
      )}
      {categories.map(([kind, label]) => {
        const rows = samples.filter((row) => reviewKind(row) === kind);
        if (!rows.length) return null;
        const needed = pending.filter((row) => reviewKind(row) === kind);
        const affected = [...new Set(rows.map((row) => row.part))];
        const done = !needed.length;
        return (
          <details
            key={kind}
            className="gs-check"
            data-mandatory={kind === "replace"}
            data-reviewed={done}
            open={!done && kind === "replace"}
          >
            <summary>
              {label}
              <span>{done ? "확인함" : needed.length}</span>
            </summary>
            {affected.map((part) => (
              <div key={part}>
                <strong>{stepTitle(content, part)}</strong>
                {rows
                  .filter((row) => row.part === part)
                  .map((row) => (
                    <div className="gs-item" key={sampleKey(row)}>
                      <button onClick={() => edit(row.part, row.path)} title="이 항목 수정">
                        {row.image && <img alt="" src={mediaUrl(owner, row.image) + "?size=thumb"} />}
                        <span>
                          <small>{row.label}</small>
                          {row.text}
                        </span>
                        <PencilLine size={14} />
                      </button>
                    </div>
                  ))}
                {kind === "replace" && kindFor(content, part) === "reviews" && (
                  <button onClick={() => remove(part)}>
                    <Trash2 size={15} />
                    후기 영역 삭제하기
                  </button>
                )}
                {kind === "replace" &&
                  part === "contact" &&
                  rows.some((row) => row.part === part && !row.path.startsWith("objects.")) && (
                    <button onClick={clearContact}>
                      <X size={15} />
                      예시 연락처만 지우기
                    </button>
                  )}
              </div>
            ))}
          </details>
        );
      })}
      <button onClick={versions} disabled={disabled}>
        <Clock3 size={16} />
        이전 버전 보기
      </button>
    </div>
  );
}

export function GuideSectionActions({ add, remove }: { add: () => void; remove?: () => void }) {
  return (
    <div className="gs-section-actions">
      <button type="button" onClick={add}>
        <Plus size={15} />
        다음에 영역 추가
      </button>
      {remove && (
        <button type="button" onClick={remove}>
          <Trash2 size={15} />
          해당 영역 삭제하기
        </button>
      )}
    </div>
  );
}
