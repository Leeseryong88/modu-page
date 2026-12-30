"use client";
import { useMemo, type ReactNode } from "react";
import { Check, ChevronRight, Trash2, Clock3, Eye, PencilLine, X } from "lucide-react";
import { type GuideState, stepTitle } from "@/lib/editor-guide";
import type { Slide } from "@/lib/editor-slides";
import { kindFor, type SectionId, type SitePart } from "@/lib/page-model";
import {
  imageIds,
  type SiteContent,
  type SiteImage,
  type SiteRecord,
  type ValidationIssue,
} from "@/lib/schema";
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
    if (!guide) return null;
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

export function ReviewActions({
  disabled,
  save,
  publishLabel,
  saving,
  blocked,
  extra,
  pending,
}: {
  disabled: boolean;
  save: () => void;
  publishLabel: string;
  saving: boolean;
  blocked: boolean;
  extra?: ReactNode;
  pending: boolean;
}) {
  return (
    <div className="gs-bottom" data-final="true">
      {extra}
      {/* Opening the deletion review must remain possible while autosave is in flight. */}
      <button type="button" disabled={disabled || (saving && !pending)} onClick={save}>
        비공개 저장
      </button>
      <button type="submit" form="publish-site" className="gs-next" disabled={disabled || saving || blocked}>
        {saving ? "저장 중…" : publishLabel}
      </button>
    </div>
  );
}

const categories: [ReviewKind, string][] = [
  ["replace", "바꾸거나 지워주세요"],
  ["facts", "상호·가격·이력 등"],
  ["photos", "사진과 로고"],
  ["copy", "제목과 소개 문구"],
];

export function FinalReview({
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
}: {
  content: SiteContent;
  state: GuideState;
  go: (id: Slide) => void;
  disabled: boolean;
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
            <button key={id} onClick={() => go(id === "overview" ? "hero" : id)}>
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
