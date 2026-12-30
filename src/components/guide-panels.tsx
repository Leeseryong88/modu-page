"use client";
import { useMemo, useState, type ReactNode } from "react";
import { SampleLocation } from "./sample-location";
import { Check, ChevronRight, Trash2, MapPin, X } from "lucide-react";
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
        {replace ? "예시 · 확인" : states[state]}
      </small>
    );
  };
}

const categories: [ReviewKind, string][] = [
  ["replace", "연락처·링크·후기 등"],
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
  clearContact,
  remove,
  restore,
  required,
  suggestions,
  accepted,
  compact,
  focusField,
}: {
  content: SiteContent;
  state: GuideState;
  go: (id: Slide) => void;
  disabled: boolean;
  required: ValidationIssue[];
  suggestions: ValidationIssue[];
  accepted: boolean;
  compact: boolean;
  focusField: (path: string) => void;
  owner: string;
  samples: SampleItem[];
  edit: (part: SitePart, path?: string) => void;
  clearContact: () => void;
  remove: (part: SitePart) => void;
  restore: (part: SectionId) => void;
}) {
  const [located, locate] = useState<string>();
  const pending = pendingExamples(samples, state.kept);
  const hasContact = samples.some(({ path }) => /^(phone|email|kakao)$|\.url$/.test(path));
  const hasExamples = samples.some(({ path }) => /^(reviews\.|address|businessInfo)|\.replace$/.test(path));
  const note =
    hasContact && hasExamples
      ? "예시 정보는 표시를 붙이고, 예시 연락처와 링크는 연결하지 않아요."
      : hasContact
        ? "예시 연락처와 외부 링크는 연결하지 않아요."
        : hasExamples
          ? "방문자가 구분할 수 있게 예시 표시를 붙여요."
          : "";
  return (
    <div className="gs-review">
      <RemovalSummary content={content} disabled={disabled} restore={restore} />
      {!!required.length && (
        <details open className="gs-required">
          <summary>
            저장할 수 없는 입력<span>{required.length}</span>
          </summary>
          {required.map(({ message, path }, i) => (
            <button type="button" key={path + i} onClick={() => focusField(path)}>
              {message}
              <ChevronRight size={16} />
            </button>
          ))}
        </details>
      )}
      {!!suggestions.length && (
        <details className="gs-suggestions">
          <summary>
            비어 있거나 연결되지 않은 곳 <span>{suggestions.length}개</span>
          </summary>
          <p>그대로 공개해도 돼요. 내용이 없는 항목과 연결할 곳이 없는 버튼은 보이지 않을 수 있어요.</p>
          {suggestions.map(({ message, path }, i) => (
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
      {samples.length ? (
        <>
          {note && <p className="sample-caution">{note}</p>}
          <details className="review-list" open={!compact}>
            <summary>
              남아 있는 예시 {samples.length}개<span>항목 보기</span>
            </summary>
            <div className="review-groups">
              <p>항목을 누르면 홈페이지에서 쓰인 위치를 볼 수 있어요.</p>
              {categories.map(([kind, label]) => {
                const rows = samples.filter((row) => reviewKind(row) === kind);
                if (!rows.length) return null;
                const needed = pending.filter((row) => reviewKind(row) === kind);
                const affected = [...new Set(rows.map((row) => row.part))];
                const done = accepted || !needed.length;
                return (
                  <details key={kind} className="gs-check" data-category={kind} data-reviewed={done}>
                    <summary>
                      {label}
                      <span>{done ? "확인함" : rows.length + "개"}</span>
                    </summary>
                    {affected.map((part) => (
                      <div key={part}>
                        <strong>{stepTitle(content, part)}</strong>
                        {rows
                          .filter((row) => row.part === part)
                          .map((row) => {
                            const key = sampleKey(row);
                            const open = key === located;
                            return (
                              <div key={key} data-sample-field={row.path} data-sample-slide={row.part}>
                                <div className="gs-item">
                                  <button
                                    type="button"
                                    onClick={() => locate(open ? undefined : key)}
                                    aria-expanded={open}
                                    title={open ? "위치 접기" : "위치 보기"}
                                  >
                                    {row.image && (
                                      <img alt="" src={mediaUrl(owner, row.image) + "?size=thumb"} />
                                    )}
                                    <span>
                                      <small>{row.label}</small>
                                      {row.text}
                                    </span>
                                    <MapPin size={16} aria-hidden />
                                  </button>
                                </div>
                                {open && (
                                  <SampleLocation
                                    content={content}
                                    owner={owner}
                                    row={row}
                                    edit={() => edit(row.part, row.path)}
                                    disabled={disabled}
                                  />
                                )}
                              </div>
                            );
                          })}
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
            </div>
          </details>
        </>
      ) : (
        <div className="gs-summary">
          <h3>
            <Check size={17} />
            남아 있는 예시가 없어요
          </h3>
        </div>
      )}
    </div>
  );
}
